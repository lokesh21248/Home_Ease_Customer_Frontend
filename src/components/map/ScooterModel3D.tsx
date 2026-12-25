/**
 * ScooterModel3D.tsx
 *
 * Pure Three.js procedural modern royal-blue electric scooter (inspired by
 * Ather / Ola / Rapido EV silhouettes). Zero PNGs, zero SVGs, zero external URLs.
 *
 * Local axes:
 *   +Z = forward (headlight / front wheel)
 *   +Y = up (handlebars / seat top)
 *   +X = rider's left
 * Ground contact plane sits at y = 0.0.
 */

import * as THREE from 'three';

export interface ScooterModelRig {
  group: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  handlebarPivot: THREE.Group;
  dispose: () => void;
}

const ROYAL_BLUE = 0x1d4ed8;
const DEEP_BLUE = 0x1e40af;
const ELECTRIC_ACCENT = 0x3b82f6;
const MATTE_BLACK = 0x111827;
const SLATE_PLASTIC = 0x1e293b;
const TYRE_RUBBER = 0x0f172a;
const ALLOY_SILVER = 0xcbd5e1;
const CHROME_SILVER = 0xe2e8f0;
const HEADLIGHT_GLOW = 0xe0f2fe;
const TAILLIGHT_RED = 0xef4444;
const SHADOW_COLOR = 0x0b1220;

function track<T extends THREE.BufferGeometry | THREE.Material>(
  list: (THREE.BufferGeometry | THREE.Material)[],
  item: T,
): T {
  list.push(item);
  return item;
}

function buildWheel(
  radius: number,
  tubeRadius: number,
  tyreMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
  discMat: THREE.Material,
  resources: (THREE.BufferGeometry | THREE.Material)[],
): THREE.Group {
  const wheel = new THREE.Group();

  // Rubber tyre aligned to roll around local X axis
  const tyreGeo = track(resources, new THREE.TorusGeometry(radius - tubeRadius * 0.85, tubeRadius, 10, 20));
  tyreGeo.rotateY(Math.PI / 2);
  const tyre = new THREE.Mesh(tyreGeo, tyreMat);
  wheel.add(tyre);

  // Inner metallic rim barrel
  const rimGeo = track(
    resources,
    new THREE.CylinderGeometry(radius - tubeRadius * 1.35, radius - tubeRadius * 1.35, tubeRadius * 1.15, 16),
  );
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // 5 alloy spokes so rotation speed is visually readable
  const spokeGeo = track(resources, new THREE.BoxGeometry(tubeRadius * 0.55, (radius - tubeRadius * 1.1) * 1.85, 0.028));
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, hubMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    wheel.add(spoke);
  }

  // Brake disc accent on left side
  const discGeo = track(resources, new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 0.014, 14));
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = tubeRadius * 0.82;
  wheel.add(disc);

  return wheel;
}

/**
 * Builds the complete procedural electric scooter rig with rotating wheels and
 * soft vertex-free concentric ground contact shadow.
 */
export function buildScooterModel(): ScooterModelRig {
  const resources: (THREE.BufferGeometry | THREE.Material)[] = [];
  const group = new THREE.Group();
  group.name = 'homeease_electric_scooter';

  // ─── Physically based materials (low count for minimal shader swaps) ───────
  const bodyMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: ROYAL_BLUE,
      metalness: 0.38,
      roughness: 0.24,
    }),
  );
  const deepBlueMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: DEEP_BLUE,
      metalness: 0.32,
      roughness: 0.3,
    }),
  );
  const accentBlueMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: ELECTRIC_ACCENT,
      metalness: 0.42,
      roughness: 0.22,
    }),
  );
  const seatMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: MATTE_BLACK,
      metalness: 0.05,
      roughness: 0.72,
    }),
  );
  const deckMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: SLATE_PLASTIC,
      metalness: 0.08,
      roughness: 0.82,
    }),
  );
  const tyreMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: TYRE_RUBBER,
      metalness: 0.04,
      roughness: 0.88,
    }),
  );
  const rimMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: ALLOY_SILVER,
      metalness: 0.78,
      roughness: 0.24,
    }),
  );
  const chromeMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: CHROME_SILVER,
      metalness: 0.88,
      roughness: 0.16,
    }),
  );
  const headlightMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: HEADLIGHT_GLOW,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.9,
      roughness: 0.12,
      metalness: 0.1,
    }),
  );
  const taillightMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: TAILLIGHT_RED,
      emissive: TAILLIGHT_RED,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }),
  );

  // ─── Soft concentric ground-contact shadow (no DOM Canvas texture required) ─
  const shadowLayers = [
    { rx: 0.52, rz: 1.08, opacity: 0.1 },
    { rx: 0.39, rz: 0.88, opacity: 0.14 },
    { rx: 0.28, rz: 0.68, opacity: 0.16 },
  ];
  for (const layer of shadowLayers) {
    const sGeo = track(resources, new THREE.CircleGeometry(1, 20));
    sGeo.rotateX(-Math.PI / 2);
    const sMat = track(
      resources,
      new THREE.MeshBasicMaterial({
        color: SHADOW_COLOR,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
      }),
    );
    const shadow = new THREE.Mesh(sGeo, sMat);
    shadow.scale.set(layer.rx, 1, layer.rz);
    shadow.position.set(0, 0.004, 0.02);
    group.add(shadow);
  }

  // ─── Wheels (front + rear, axle height = wheelRadius = 0.24) ───────────────
  const wheelRadius = 0.24;
  const wheelTube = 0.068;

  const frontWheel = buildWheel(wheelRadius, wheelTube, tyreMat, rimMat, chromeMat, rimMat, resources);
  frontWheel.position.set(0, wheelRadius, 0.64);
  group.add(frontWheel);

  const rearWheel = buildWheel(wheelRadius, wheelTube * 1.12, tyreMat, rimMat, chromeMat, rimMat, resources);
  rearWheel.position.set(0, wheelRadius, -0.58);
  group.add(rearWheel);

  // ─── Curved lower chassis & flat rider footboard ───────────────────────────
  const deckGeo = track(resources, new THREE.BoxGeometry(0.42, 0.09, 0.72));
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, 0.27, 0.04);
  group.add(deck);

  // Side floorboard skirt panels in royal blue
  const skirtShape = new THREE.Shape();
  skirtShape.moveTo(-0.34, 0);
  skirtShape.lineTo(0.42, 0);
  skirtShape.quadraticCurveTo(0.48, 0.06, 0.44, 0.12);
  skirtShape.lineTo(-0.3, 0.12);
  skirtShape.quadraticCurveTo(-0.38, 0.06, -0.34, 0);
  const skirtGeo = track(
    resources,
    new THREE.ExtrudeGeometry(skirtShape, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 }),
  );
  skirtGeo.rotateY(Math.PI / 2);
  const leftSkirt = new THREE.Mesh(skirtGeo, bodyMat);
  leftSkirt.position.set(0.18, 0.23, 0.02);
  group.add(leftSkirt);
  const rightSkirt = new THREE.Mesh(skirtGeo, bodyMat);
  rightSkirt.position.set(-0.225, 0.23, 0.02);
  group.add(rightSkirt);

  // ─── Sculpted rear body cowling (extruded side profile) ────────────────────
  const rearProfile = new THREE.Shape();
  rearProfile.moveTo(-0.76, 0.42);
  rearProfile.quadraticCurveTo(-0.8, 0.64, -0.58, 0.72);
  rearProfile.lineTo(-0.08, 0.69);
  rearProfile.quadraticCurveTo(0.06, 0.56, 0.0, 0.31);
  rearProfile.lineTo(-0.56, 0.31);
  rearProfile.quadraticCurveTo(-0.74, 0.34, -0.76, 0.42);
  const rearBodyGeo = track(
    resources,
    new THREE.ExtrudeGeometry(rearProfile, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 3,
    }),
  );
  rearBodyGeo.translate(0, 0, -0.18);
  rearBodyGeo.rotateY(Math.PI / 2);
  const rearBody = new THREE.Mesh(rearBodyGeo, bodyMat);
  group.add(rearBody);

  // Subtle side accent stripes on rear cowling
  const stripeGeo = track(resources, new THREE.BoxGeometry(0.49, 0.032, 0.46));
  const stripe = new THREE.Mesh(stripeGeo, accentBlueMat);
  stripe.position.set(0, 0.53, -0.44);
  stripe.rotation.x = 0.08;
  group.add(stripe);

  // Rear grab rail (metallic)
  const railGeo = track(resources, new THREE.TorusGeometry(0.16, 0.02, 8, 14, Math.PI));
  railGeo.rotateX(Math.PI / 2);
  const rail = new THREE.Mesh(railGeo, chromeMat);
  rail.position.set(0, 0.78, -0.7);
  rail.rotation.z = Math.PI;
  group.add(rail);

  // Glowing red rear tail light strip
  const tailGeo = track(resources, new THREE.BoxGeometry(0.24, 0.055, 0.06));
  const tailLight = new THREE.Mesh(tailGeo, taillightMat);
  tailLight.position.set(0, 0.61, -0.82);
  group.add(tailLight);

  // Rear mudguard flap
  const rearGuardGeo = track(resources, new THREE.BoxGeometry(0.17, 0.22, 0.04));
  const rearGuard = new THREE.Mesh(rearGuardGeo, deckMat);
  rearGuard.position.set(0, 0.35, -0.83);
  rearGuard.rotation.x = -0.32;
  group.add(rearGuard);

  // ─── Plush contoured black seat ────────────────────────────────────────────
  const seatBaseGeo = track(resources, new THREE.BoxGeometry(0.36, 0.11, 0.62));
  const seatBase = new THREE.Mesh(seatBaseGeo, seatMat);
  seatBase.position.set(0, 0.77, -0.36);
  group.add(seatBase);

  const seatFrontGeo = track(resources, new THREE.CylinderGeometry(0.13, 0.175, 0.11, 12));
  seatFrontGeo.scale(1.0, 1.0, 1.15);
  const seatFront = new THREE.Mesh(seatFrontGeo, seatMat);
  seatFront.position.set(0, 0.77, -0.06);
  group.add(seatFront);

  const seatRearGeo = track(resources, new THREE.SphereGeometry(0.18, 12, 10));
  seatRearGeo.scale(1.0, 0.36, 0.85);
  const seatRear = new THREE.Mesh(seatRearGeo, seatMat);
  seatRear.position.set(0, 0.81, -0.62);
  group.add(seatRear);

  // ─── Sculpted curved front apron & leg-shield ──────────────────────────────
  const apronProfile = new THREE.Shape();
  apronProfile.moveTo(0.28, 0.3);
  apronProfile.lineTo(0.46, 0.32);
  apronProfile.quadraticCurveTo(0.7, 0.56, 0.62, 0.96);
  apronProfile.quadraticCurveTo(0.55, 1.06, 0.44, 1.04);
  apronProfile.quadraticCurveTo(0.38, 0.72, 0.28, 0.3);
  const apronGeo = track(
    resources,
    new THREE.ExtrudeGeometry(apronProfile, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.035,
      bevelSegments: 3,
    }),
  );
  apronGeo.translate(0, 0, -0.17);
  apronGeo.rotateY(Math.PI / 2);
  const apron = new THREE.Mesh(apronGeo, bodyMat);
  group.add(apron);

  // Inner dark leg-shield panel
  const innerShieldGeo = track(resources, new THREE.BoxGeometry(0.32, 0.58, 0.1));
  const innerShield = new THREE.Mesh(innerShieldGeo, deckMat);
  innerShield.position.set(0, 0.63, 0.38);
  innerShield.rotation.x = 0.22;
  group.add(innerShield);

  // Glowing front LED headlight bar & DRL bezel
  const bezelGeo = track(resources, new THREE.BoxGeometry(0.28, 0.095, 0.08));
  const bezel = new THREE.Mesh(bezelGeo, deepBlueMat);
  bezel.position.set(0, 0.86, 0.65);
  bezel.rotation.x = -0.18;
  group.add(bezel);

  const headGeo = track(resources, new THREE.BoxGeometry(0.23, 0.058, 0.04));
  const headlight = new THREE.Mesh(headGeo, headlightMat);
  headlight.position.set(0, 0.86, 0.695);
  headlight.rotation.x = -0.18;
  group.add(headlight);

  // Front mudguard / fender curving over front wheel
  const fenderGeo = track(
    resources,
    new THREE.TorusGeometry(wheelRadius + 0.055, 0.055, 8, 14, Math.PI * 0.72),
  );
  fenderGeo.rotateY(Math.PI / 2);
  fenderGeo.rotateX(Math.PI * 0.14);
  const fender = new THREE.Mesh(fenderGeo, bodyMat);
  fender.position.set(0, wheelRadius + 0.02, 0.64);
  group.add(fender);

  // Twin metallic front fork struts
  const forkGeo = track(resources, new THREE.CylinderGeometry(0.022, 0.024, 0.44, 8));
  for (const side of [-0.095, 0.095]) {
    const fork = new THREE.Mesh(forkGeo, chromeMat);
    fork.position.set(side, 0.42, 0.56);
    fork.rotation.x = -0.26;
    group.add(fork);
  }

  // ─── Handlebars, digital dash visor & rear-view mirrors ────────────────────
  const handlebarPivot = new THREE.Group();
  handlebarPivot.position.set(0, 1.06, 0.46);
  group.add(handlebarPivot);

  // Steering neck cowl
  const neckGeo = track(resources, new THREE.BoxGeometry(0.26, 0.13, 0.2));
  const neck = new THREE.Mesh(neckGeo, bodyMat);
  neck.position.set(0, 0.02, 0);
  handlebarPivot.add(neck);

  // Small dark digital instrument visor
  const visorGeo = track(resources, new THREE.BoxGeometry(0.2, 0.09, 0.03));
  const visor = new THREE.Mesh(visorGeo, seatMat);
  visor.position.set(0, 0.09, 0.08);
  visor.rotation.x = -0.35;
  handlebarPivot.add(visor);

  // Handlebar swept bar + rubber grips (grip centers sit around x = +-0.32, y = 0.03, z = -0.05)
  const barGeo = track(resources, new THREE.CylinderGeometry(0.02, 0.02, 0.52, 8));
  barGeo.rotateZ(Math.PI / 2);
  const bar = new THREE.Mesh(barGeo, chromeMat);
  bar.position.set(0, 0.02, -0.02);
  handlebarPivot.add(bar);

  const gripGeo = track(resources, new THREE.CylinderGeometry(0.028, 0.028, 0.13, 8));
  gripGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(gripGeo, seatMat);
    grip.position.set(side * 0.29, 0.02, -0.045);
    grip.rotation.y = side * -0.18;
    handlebarPivot.add(grip);

    // Chrome mirror stalk
    const stemGeo = track(resources, new THREE.CylinderGeometry(0.008, 0.009, 0.22, 6));
    const stem = new THREE.Mesh(stemGeo, chromeMat);
    stem.position.set(side * 0.22, 0.14, 0.02);
    stem.rotation.z = side * -0.38;
    handlebarPivot.add(stem);

    // Mirror housing
    const mirrorGeo = track(resources, new THREE.BoxGeometry(0.09, 0.052, 0.024));
    const mirror = new THREE.Mesh(mirrorGeo, seatMat);
    mirror.position.set(side * 0.27, 0.24, 0.025);
    mirror.rotation.y = side * 0.2;
    handlebarPivot.add(mirror);
  }

  const dispose = () => {
    for (const r of resources) {
      r.dispose();
    }
  };

  return { group, frontWheel, rearWheel, handlebarPivot, dispose };
}
