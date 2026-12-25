/**
 * FemaleRiderModel3D.tsx
 *
 * Original procedural 3D stylized female HomeEase service professional sitting
 * naturally on ScooterModel3D. Zero external images, zero PNGs, zero SVGs.
 *
 * Appearance:
 *   - Premium glossy royal-blue helmet with white racing stripe & tinted visor
 *   - Dark hair ponytail tucked naturally behind helmet
 *   - Royal-blue HomeEase polo uniform with white collar & tiny house emblem
 *   - Compact structured navy service backpack
 *   - Navy trousers with bent seated posture
 *   - White sneakers resting squarely on scooter footrests
 *   - Both hands gripping left/right scooter handlebars
 */

import * as THREE from 'three';

export interface FemaleRiderRig {
  group: THREE.Group;
  head: THREE.Group;
  torso: THREE.Group;
  dispose: () => void;
}

const HELMET_BLUE = 0x1e40af;
const HELMET_STRIPE = 0xf8fafc;
const POLO_BLUE = 0x2563eb;
const TROUSERS_NAVY = 0x0f2557;
const BACKPACK_NAVY = 0x172554;
const WHITE_SHOE = 0xf8fafc;
const SKIN_TONE = 0xd9a074;
const HAIR_DARK = 0x231922;
const VISOR_TINT = 0x0f172a;
const SOLE_BLUE = 0x1d4ed8;

function track<T extends THREE.BufferGeometry | THREE.Material>(
  list: (THREE.BufferGeometry | THREE.Material)[],
  item: T,
): T {
  list.push(item);
  return item;
}

function addLimbSegment(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  rTop: number,
  rBottom: number,
  mat: THREE.Material,
  resources: (THREE.BufferGeometry | THREE.Material)[],
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = track(resources, new THREE.CylinderGeometry(rTop, rBottom, len, 9));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

/**
 * Builds the seated female HomeEase rider aligned precisely to ScooterModel3D's
 * seat (y=0.82, z=-0.28), footboard (y=0.315, z=0.16), and handlebar grips
 * (x=+-0.29, y=1.08, z=0.415).
 */
export function buildFemaleRiderModel(): FemaleRiderRig {
  const resources: (THREE.BufferGeometry | THREE.Material)[] = [];
  const group = new THREE.Group();
  group.name = 'homeease_female_rider';

  const helmetMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: HELMET_BLUE,
      metalness: 0.35,
      roughness: 0.18,
    }),
  );
  const stripeMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: HELMET_STRIPE,
      metalness: 0.12,
      roughness: 0.32,
    }),
  );
  const visorMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: VISOR_TINT,
      transparent: true,
      opacity: 0.68,
      metalness: 0.65,
      roughness: 0.14,
    }),
  );
  const poloMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: POLO_BLUE,
      metalness: 0.06,
      roughness: 0.62,
    }),
  );
  const trousersMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: TROUSERS_NAVY,
      metalness: 0.04,
      roughness: 0.78,
    }),
  );
  const backpackMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: BACKPACK_NAVY,
      metalness: 0.1,
      roughness: 0.7,
    }),
  );
  const shoeMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: WHITE_SHOE,
      metalness: 0.05,
      roughness: 0.55,
    }),
  );
  const soleMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: SOLE_BLUE,
      metalness: 0.08,
      roughness: 0.65,
    }),
  );
  const skinMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: SKIN_TONE,
      metalness: 0.02,
      roughness: 0.58,
    }),
  );
  const hairMat = track(
    resources,
    new THREE.MeshStandardMaterial({
      color: HAIR_DARK,
      metalness: 0.08,
      roughness: 0.72,
    }),
  );

  // ─── Pelvis / Seated hips on scooter seat ──────────────────────────────────
  const pelvisGeo = track(resources, new THREE.SphereGeometry(0.145, 12, 10));
  pelvisGeo.scale(1.06, 0.72, 0.92);
  const pelvis = new THREE.Mesh(pelvisGeo, trousersMat);
  pelvis.position.set(0, 0.87, -0.26);
  group.add(pelvis);

  // ─── Bent seated legs (navy trousers) & white shoes on footboard ───────────
  const shoeGeo = track(resources, new THREE.BoxGeometry(0.085, 0.068, 0.18));
  const soleGeo = track(resources, new THREE.BoxGeometry(0.09, 0.022, 0.19));
  const kneeGeo = track(resources, new THREE.SphereGeometry(0.062, 8, 8));

  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.1, 0.86, -0.24);
    const knee = new THREE.Vector3(side * 0.155, 0.71, 0.14);
    const ankle = new THREE.Vector3(side * 0.155, 0.365, 0.16);

    addLimbSegment(group, hip, knee, 0.065, 0.056, trousersMat, resources);
    const kneeCap = new THREE.Mesh(kneeGeo, trousersMat);
    kneeCap.position.copy(knee);
    group.add(kneeCap);
    addLimbSegment(group, knee, ankle, 0.058, 0.044, trousersMat, resources);

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(side * 0.155, 0.352, 0.21);
    group.add(shoe);

    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(side * 0.155, 0.323, 0.21);
    group.add(sole);
  }

  // ─── Torso (HomeEase blue polo, slight natural forward riding lean) ────────
  const torso = new THREE.Group();
  torso.position.set(0, 0.92, -0.26);
  torso.rotation.x = 0.22; // Natural forward riding posture toward handlebars
  group.add(torso);

  const chestGeo = track(resources, new THREE.CylinderGeometry(0.148, 0.122, 0.44, 12));
  chestGeo.scale(1.08, 1.0, 0.76);
  const chest = new THREE.Mesh(chestGeo, poloMat);
  chest.position.set(0, 0.24, 0);
  torso.add(chest);

  // Soft shoulders cap
  const shoulderBarGeo = track(resources, new THREE.SphereGeometry(0.155, 10, 8));
  shoulderBarGeo.scale(1.22, 0.42, 0.68);
  const shoulderCap = new THREE.Mesh(shoulderBarGeo, poloMat);
  shoulderCap.position.set(0, 0.43, 0);
  torso.add(shoulderCap);

  // Crisp white polo collar
  const collarGeo = track(resources, new THREE.TorusGeometry(0.072, 0.017, 6, 12));
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, stripeMat);
  collar.position.set(0, 0.47, 0.01);
  torso.add(collar);

  // Professional compact service backpack
  const packGeo = track(resources, new THREE.BoxGeometry(0.24, 0.3, 0.13));
  const pack = new THREE.Mesh(packGeo, backpackMat);
  pack.position.set(0, 0.26, -0.155);
  torso.add(pack);

  const packTopGeo = track(resources, new THREE.CylinderGeometry(0.065, 0.065, 0.24, 8));
  packTopGeo.rotateZ(Math.PI / 2);
  const packTop = new THREE.Mesh(packTopGeo, backpackMat);
  packTop.position.set(0, 0.41, -0.155);
  torso.add(packTop);

  // Tiny white HomeEase house emblem on the backpack rear face (readable from behind/top!)
  const emblemBaseGeo = track(resources, new THREE.BoxGeometry(0.075, 0.055, 0.012));
  const emblemBase = new THREE.Mesh(emblemBaseGeo, stripeMat);
  emblemBase.position.set(0, 0.28, -0.222);
  torso.add(emblemBase);

  const emblemRoofGeo = track(resources, new THREE.ConeGeometry(0.058, 0.046, 4));
  emblemRoofGeo.rotateY(Math.PI / 4);
  const emblemRoof = new THREE.Mesh(emblemRoofGeo, stripeMat);
  emblemRoof.position.set(0, 0.326, -0.222);
  torso.add(emblemRoof);

  // Subtle shoulder backpack straps
  const strapGeo = track(resources, new THREE.BoxGeometry(0.032, 0.34, 0.14));
  for (const side of [-0.095, 0.095]) {
    const strap = new THREE.Mesh(strapGeo, backpackMat);
    strap.position.set(side, 0.27, -0.04);
    torso.add(strap);
  }

  // ─── Arms reaching cleanly forward to both handlebar grips ─────────────────
  // Compute grip positions in group space (matching ScooterModel3D grips)
  const handGeo = track(resources, new THREE.SphereGeometry(0.038, 8, 8));
  const elbowGeo = track(resources, new THREE.SphereGeometry(0.042, 8, 8));
  const sleeveGeo = track(resources, new THREE.SphereGeometry(0.056, 8, 8));

  for (const side of [-1, 1]) {
    const shoulder = new THREE.Vector3(side * 0.195, 1.32, -0.17);
    const elbow = new THREE.Vector3(side * 0.26, 1.17, 0.1);
    const gripHand = new THREE.Vector3(side * 0.29, 1.09, 0.415);

    const sleeve = new THREE.Mesh(sleeveGeo, poloMat);
    sleeve.position.copy(shoulder);
    group.add(sleeve);

    addLimbSegment(group, shoulder, elbow, 0.046, 0.038, poloMat, resources);
    const elbowCap = new THREE.Mesh(elbowGeo, skinMat);
    elbowCap.position.copy(elbow);
    group.add(elbowCap);
    addLimbSegment(group, elbow, gripHand, 0.036, 0.03, skinMat, resources);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.copy(gripHand);
    group.add(hand);
  }

  // ─── Neck, head, ponytail & premium blue helmet ────────────────────────────
  const head = new THREE.Group();
  head.position.set(0, 1.48, -0.13);
  group.add(head);

  const neckGeo = track(resources, new THREE.CylinderGeometry(0.048, 0.055, 0.09, 8));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, -0.09, 0);
  head.add(neck);

  // Inner head / face visible beneath tinted visor edge
  const faceGeo = track(resources, new THREE.SphereGeometry(0.118, 12, 10));
  const face = new THREE.Mesh(faceGeo, skinMat);
  face.position.set(0, 0.03, 0.02);
  head.add(face);

  // Glossy royal-blue open-face helmet shell
  const helmetGeo = track(resources, new THREE.SphereGeometry(0.148, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68));
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.045, 0);
  helmet.rotation.x = -0.12;
  head.add(helmet);

  // Crisp white helmet center stripe
  const hStripeGeo = track(
    resources,
    new THREE.TorusGeometry(0.149, 0.013, 6, 14, Math.PI * 0.72),
  );
  hStripeGeo.rotateY(Math.PI / 2);
  hStripeGeo.rotateX(-0.98);
  const hStripe = new THREE.Mesh(hStripeGeo, stripeMat);
  hStripe.position.set(0, 0.045, 0);
  head.add(hStripe);

  // Tinted curved front helmet visor
  const visorGeo = track(
    resources,
    new THREE.SphereGeometry(0.142, 12, 8, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.3, Math.PI * 0.22),
  );
  visorGeo.rotateY(-Math.PI / 2);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.042, 0.025);
  head.add(visor);

  // Flowing dark hair ponytail behind helmet (instant readable female silhouette)
  const hairBaseGeo = track(resources, new THREE.SphereGeometry(0.068, 8, 8));
  const hairBase = new THREE.Mesh(hairBaseGeo, hairMat);
  hairBase.position.set(0, -0.02, -0.14);
  head.add(hairBase);

  const ponyGeo = track(resources, new THREE.ConeGeometry(0.056, 0.22, 8));
  ponyGeo.rotateX(Math.PI * 0.82);
  const pony = new THREE.Mesh(ponyGeo, hairMat);
  pony.position.set(0, -0.11, -0.185);
  head.add(pony);

  const dispose = () => {
    for (const r of resources) {
      r.dispose();
    }
  };

  return { group, head, torso, dispose };
}
