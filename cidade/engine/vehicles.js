import * as THREE from 'three';

/** Create the player's lightweight arcade vehicle. +Z is forward. */
export function createVehicle(scene) {
  const root = new THREE.Group();
  root.name = 'vehicle';
  root.position.set(0, 0, 0);
  scene.add(root);

  const paint = new THREE.MeshStandardMaterial({ color: 0x2366a8, metalness: 0.62, roughness: 0.27 });
  const darkPaint = new THREE.MeshStandardMaterial({ color: 0x142b40, metalness: 0.48, roughness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x15364a, metalness: 0.25, roughness: 0.16, transparent: true, opacity: 0.74 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x111820, metalness: 0.35, roughness: 0.64 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.92 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xc6d2dc, metalness: 0.82, roughness: 0.24 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffd783, emissiveIntensity: 1.8, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8f1015, emissive: 0x260000, emissiveIntensity: 0.45, roughness: 0.24 });

  function box(parent, name, size, position, material, bevel = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
    mesh.name = name;
    mesh.position.set(position[0], position[1], position[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function lamp(parent, name, size, position, material) {
    const mesh = box(parent, name, size, position, material);
    return mesh;
  }

  // Low underbody and sculpted-looking layered bodywork.
  box(root, 'chassis', [1.72, 0.34, 4.18], [0, 0.57, -0.02], trim);
  box(root, 'lower_sill', [1.96, 0.24, 3.57], [0, 0.68, -0.02], darkPaint);
  box(root, 'main_body', [1.92, 0.53, 4.25], [0, 0.88, 0], paint);
  box(root, 'hood', [1.78, 0.12, 1.29], [0, 1.18, 1.40], paint);
  box(root, 'trunk_lid', [1.76, 0.10, 0.67], [0, 1.17, -1.76], paint);
  box(root, 'front_bumper', [1.96, 0.19, 0.20], [0, 0.69, 2.14], darkPaint);
  box(root, 'rear_bumper', [1.96, 0.19, 0.20], [0, 0.68, -2.15], darkPaint);
  box(root, 'front_grille', [0.62, 0.18, 0.035], [0, 0.99, 2.143], trim);
  box(root, 'grille_bar', [0.48, 0.025, 0.02], [0, 0.99, 2.17], alloy);

  // Cabin: roof, windshield/rear glass and side glazing, kept as simple meshes.
  box(root, 'cabin_base', [1.49, 0.10, 1.82], [0, 1.23, -0.04], darkPaint);
  box(root, 'cabin_shell', [1.42, 0.60, 1.67], [0, 1.55, -0.07], paint);
  box(root, 'roof', [1.32, 0.10, 1.18], [0, 1.88, -0.14], darkPaint);
  box(root, 'windshield', [1.29, 0.43, 0.035], [0, 1.57, 0.80], glass);
  box(root, 'rear_glass', [1.24, 0.39, 0.035], [0, 1.56, -0.93], glass);
  for (const side of [-1, 1]) {
    box(root, `side_window_front_${side}`, [0.035, 0.38, 0.69], [side * 0.727, 1.57, 0.34], glass);
    box(root, `side_window_rear_${side}`, [0.035, 0.35, 0.55], [side * 0.727, 1.56, -0.48], glass);
    box(root, `door_trim_${side}`, [0.035, 0.045, 1.30], [side * 0.968, 0.91, -0.13], darkPaint);
    box(root, `mirror_${side}`, [0.19, 0.12, 0.22], [side * 0.98, 1.30, 0.67], darkPaint);
    box(root, `mirror_glass_${side}`, [0.13, 0.075, 0.14], [side * 1.04, 1.31, 0.68], alloy);
  }
  // Subtle interior visible through glass.
  box(root, 'dashboard', [1.23, 0.12, 0.34], [0, 1.30, 0.54], trim);
  box(root, 'seat_front_l', [0.48, 0.34, 0.39], [-0.38, 1.30, -0.05], trim);
  box(root, 'seat_front_r', [0.48, 0.34, 0.39], [0.38, 1.30, -0.05], trim);

  // Headlamps, indicators and tail lamps.
  for (const side of [-1, 1]) {
    lamp(root, `headlamp_${side}`, [0.38, 0.18, 0.055], [side * 0.68, 1.04, 2.14], headMat);
    lamp(root, `tail_lamp_${side}`, [0.36, 0.19, 0.055], [side * 0.68, 1.01, -2.14], tailMat);
    lamp(root, `indicator_${side}`, [0.11, 0.09, 0.045], [side * 0.88, 1.04, 2.14], headMat);
  }

  const wheelRadius = 0.37;
  const wheelY = wheelRadius;
  const wheelX = 0.91;
  const frontZ = 1.34;
  const rearZ = -1.40;
  const wheels = [];
  const frontPivots = [];
  for (const side of [-1, 1]) {
    for (const isFront of [true, false]) {
      const pivot = new THREE.Group();
      pivot.name = isFront ? `front_steer_${side}` : `rear_wheel_mount_${side}`;
      pivot.position.set(side * wheelX, wheelY, isFront ? frontZ : rearZ);
      root.add(pivot);
      if (isFront) frontPivots.push(pivot);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.24, 16, 1), rubber);
      tire.name = isFront ? `front_tire_${side}` : `rear_tire_${side}`;
      tire.rotation.z = Math.PI / 2; // axle along X
      tire.castShadow = true;
      tire.receiveShadow = true;
      pivot.add(tire);
      // A small central hub and ring on each outer face.
      for (const face of [-1, 1]) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.255, 12), alloy);
        hub.name = `wheel_hub_${side}_${isFront}_${face}`;
        hub.rotation.z = Math.PI / 2;
        hub.position.x = face * 0.012;
        pivot.add(hub);
        const center = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.265, 10), darkPaint);
        center.rotation.z = Math.PI / 2;
        center.position.x = face * 0.016;
        pivot.add(center);
      }
      wheels.push({ pivot, isFront });
    }
  }

  // Lightweight brake glow, avoiding point lights per vehicle.
  const brakeGlowMat = new THREE.MeshBasicMaterial({ color: 0xff1a12, transparent: true, opacity: 0.0 });
  const brakeGlows = [];
  for (const side of [-1, 1]) {
    const glow = box(root, `brake_glow_${side}`, [0.39, 0.22, 0.025], [side * 0.68, 1.01, -2.18], brakeGlowMat);
    brakeGlows.push(glow);
  }

  const speed = { value: 0, max: 34, reverseMax: 11, get kmh() { return this.value * 3.6; } };
  let lateralVelocity = 0;
  let steerAngle = 0;
  let wheelSpin = 0;
  const velocity = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const MAX_STEER = 0.58;

  function update(dt, input = {}, collisionTest = null, groundHeightAt = null) {
    dt = Math.max(0, Math.min(Number(dt) || 0, 0.05));
    const steer = THREE.MathUtils.clamp(Number(input.steer) || 0, -1, 1);
    const throttle = THREE.MathUtils.clamp(Number(input.throttle) || 0, 0, 1);
    const brake = THREE.MathUtils.clamp(Number(input.brake) || 0, 0, 1);
    const sensitivity = THREE.MathUtils.clamp(Number.isFinite(input.sensitivity) ? input.sensitivity : 1, 0.1, 3);
    const turbo = !!input.turbo;

    // Pedals: brake first sheds forward momentum, then becomes arcade reverse;
    // throttle similarly frees a reversing car before pulling it forward.
    const driveAccel = 13.2 * (turbo && throttle > 0 ? 1.38 : 1);
    if (throttle > 0) {
      if (speed.value < -0.05) speed.value = Math.min(0, speed.value + 18 * throttle * dt);
      else speed.value += driveAccel * throttle * dt;
    }
    if (brake > 0) {
      if (speed.value > 0.05) speed.value = Math.max(0, speed.value - 21 * brake * dt);
      else speed.value -= 8.2 * brake * dt;
    }
    if (throttle === 0 && brake === 0) {
      const rollingDrag = 1.35 + Math.abs(speed.value) * 0.035;
      speed.value = THREE.MathUtils.damp(speed.value, 0, rollingDrag, dt);
    }
    speed.value = THREE.MathUtils.clamp(speed.value, -speed.reverseMax, speed.max * (turbo ? 1.28 : 1));

    // Steering wheel eases to input and self-centres; steering authority eases
    // down at very low speed and is reversed while backing up.
    const wantedSteer = steer * sensitivity * MAX_STEER;
    steerAngle = THREE.MathUtils.damp(steerAngle, wantedSteer, 8.5, dt);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(speed.value) / 3.0, 0, 1);
    const yawRate = steerAngle * speed.value * 0.32;
    root.rotation.y -= yawRate * dt;
    for (const pivot of frontPivots) pivot.rotation.y = -steerAngle * 0.72;

    // Integrate forward and lateral velocity separately. Lateral damping gives
    // a controllable arcade slide rather than teleport-like sideways movement.
    forward.set(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y));
    right.set(-forward.z, 0, forward.x);
    const turnSlip = steerAngle * speed.value * speedFactor * 0.12;
    lateralVelocity += turnSlip * dt;
    lateralVelocity = THREE.MathUtils.damp(lateralVelocity, 0, 2.7 + Math.abs(speed.value) * 0.12, dt);
    velocity.copy(forward).multiplyScalar(speed.value).addScaledVector(right, lateralVelocity);
    const startX = root.position.x, startZ = root.position.z;
    const nextX = startX + velocity.x * dt, nextZ = startZ + velocity.z * dt;
    if (typeof collisionTest === 'function' && collisionTest(nextX, nextZ)) {
      // Try each axis independently so walls do not trap the car; never teleport it.
      let moved = false;
      if (!collisionTest(nextX, startZ)) { root.position.x = nextX; moved = true; }
      if (!collisionTest(root.position.x, nextZ)) { root.position.z = nextZ; moved = true; }
      if (!moved) { speed.value = 0; lateralVelocity = 0; }
    } else {
      root.position.x = nextX;
      root.position.z = nextZ;
    }
    // World surface height keeps the car grounded and follows procedural ramps.
    const ground = typeof groundHeightAt === 'function' ? Number(groundHeightAt(root.position.x, root.position.z)) : 0;
    root.position.y = Number.isFinite(ground) ? Math.max(0, ground) : 0;

    wheelSpin += speed.value * dt / wheelRadius;
    for (const wheel of wheels) {
      for (const part of wheel.pivot.children) part.rotation.y = wheelSpin;
    }
    const braking = brake > 0.05;
    tailMat.emissive.setHex(braking ? 0xff1308 : 0x260000);
    tailMat.emissiveIntensity = braking ? 2.8 : 0.45;
    brakeGlowMat.opacity = braking ? 0.8 : 0;
    return speed.value;
  }

  return { root, get speed() { return speed.value; }, update };
}
