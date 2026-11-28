import * as THREE from 'three';
import { CardboardMaterialLibrary } from './textures';
import { EnemyArchetype, WeaponId } from './types';

export interface WeaponViewModel {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  movingPart?: THREE.Object3D;
}

export interface EnemyModelRig {
  root: THREE.Group;
  upperBody: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  hitMeshes: THREE.Mesh[];
  flashMaterials: THREE.MeshStandardMaterial[];
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  baseBarY: number;
  baseAlertY: number;
  alertMarker: THREE.Group;
  suspicionCard: THREE.Mesh;
  searchCard: THREE.Mesh;
  alertCard: THREE.Mesh;
  suspicionBarGroup: THREE.Group;
  suspicionBarFill: THREE.Mesh;
  bossArmorGroup?: THREE.Group;
}

interface DetectionMarkerAssets {
  cardGeo: THREE.PlaneGeometry;
  barBgGeo: THREE.PlaneGeometry;
  barFillGeo: THREE.PlaneGeometry;
  suspicionMat: THREE.MeshBasicMaterial;
  searchMat: THREE.MeshBasicMaterial;
  alertMat: THREE.MeshBasicMaterial;
  barBgMat: THREE.MeshBasicMaterial;
  barFillMat: THREE.MeshBasicMaterial;
}

let cachedDetectionAssets: DetectionMarkerAssets | null = null;

function createCraftSignTexture(
  symbol: '?' | '!',
  bgHex: string,
  borderHex: string,
  inkHex: string,
  tapeHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);

    // Slight hand-cut paper card tilt
    ctx.save();
    ctx.translate(64, 68);
    ctx.rotate(symbol === '!' ? 0.045 : -0.04);

    // Paper drop edge shadow
    ctx.fillStyle = 'rgba(35, 26, 19, 0.35)';
    ctx.fillRect(-40, -40, 84, 84);

    // Paper body
    ctx.fillStyle = bgHex;
    ctx.fillRect(-44, -44, 88, 88);

    // Crisp hand-drawn ink outline
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(-41, -41, 82, 82);

    // Tiny masking tape strip at top center
    ctx.fillStyle = tapeHex;
    ctx.fillRect(-20, -54, 40, 16);
    ctx.strokeStyle = 'rgba(58, 42, 26, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-20, -54, 40, 16);

    // Bold marker glyph
    ctx.fillStyle = inkHex;
    ctx.font = 'bold 68px "Fredoka", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 0, 4);

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getDetectionMarkerAssets(): DetectionMarkerAssets {
  if (cachedDetectionAssets) return cachedDetectionAssets;

  const suspicionTex = createCraftSignTexture('?', '#F8F0DC', '#3A2819', '#B45309', '#E9D9B2');
  const searchTex = createCraftSignTexture('?', '#EFE6D1', '#5A4634', '#5A4634', '#DFCFA8');
  const alertTex = createCraftSignTexture('!', '#F4C95D', '#231A13', '#B82924', '#F6EFE0');

  cachedDetectionAssets = {
    cardGeo: new THREE.PlaneGeometry(0.46, 0.46),
    barBgGeo: new THREE.PlaneGeometry(0.44, 0.068),
    barFillGeo: new THREE.PlaneGeometry(0.4, 0.044),
    suspicionMat: new THREE.MeshBasicMaterial({
      map: suspicionTex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
    }),
    searchMat: new THREE.MeshBasicMaterial({
      map: searchTex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
    }),
    alertMat: new THREE.MeshBasicMaterial({
      map: alertTex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
    }),
    barBgMat: new THREE.MeshBasicMaterial({
      color: 0x231a13,
      side: THREE.DoubleSide,
    }),
    barFillMat: new THREE.MeshBasicMaterial({
      color: 0xd97706,
      side: THREE.DoubleSide,
    }),
  };

  return cachedDetectionAssets;
}

function createMuzzleStar(mats: CardboardMaterialLibrary): THREE.Group {
  const starGroup = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
  });

  // Hand-cut 2D cardboard star burst crossed in 3 planes
  const shape = new THREE.Shape();
  const spikes = 7;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 0.16 : 0.055;
    const angle = (i / (spikes * 2)) * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  const p1 = new THREE.Mesh(geo, flashMat);
  const p2 = new THREE.Mesh(geo, innerMat);
  p2.scale.setScalar(0.68);
  p2.position.z = -0.01;
  p2.rotation.z = 0.4;

  const p3 = new THREE.Mesh(geo, flashMat);
  p3.rotation.y = Math.PI / 2;
  p3.scale.set(0.85, 0.85, 0.85);

  starGroup.add(p1, p2, p3);
  starGroup.visible = false;
  // Keep reference to mats for consistent signature
  void mats;
  return starGroup;
}

export function createWeaponViewModel(
  weaponId: WeaponId,
  mats: CardboardMaterialLibrary
): WeaponViewModel {
  const root = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();
  const muzzleFlash = createMuzzleStar(mats);

  if (weaponId === 'blaster') {
    // Gummiband-Blaster (7 distinct parts: folded body, barrel tube, twin rubber bands, tape grip, clothespin trigger, paperclip sight)
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.13, 0.42),
      mats.cardboardBase
    );
    body.position.set(0, 0, -0.14);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.035, 0.36, 12),
      mats.cardboardLight
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, -0.34);

    const barrelRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.034, 0.008, 8, 14),
      mats.markerRed
    );
    barrelRim.position.set(0, 0.045, -0.52);

    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.19, 0.11),
      mats.cardboardDark
    );
    grip.position.set(0, -0.11, -0.02);
    grip.rotation.x = 0.22;

    const tapeWrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.118, 0.06, 0.14),
      mats.packingTapeYellow
    );
    tapeWrap.position.set(0, 0.01, -0.17);

    // Stretched rubber bands on both sides
    const bandGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.44, 8);
    const bandL = new THREE.Mesh(bandGeo, mats.rubberBand);
    bandL.rotation.x = Math.PI / 2;
    bandL.position.set(-0.062, 0.035, -0.27);
    const bandR = bandL.clone();
    bandR.position.x = 0.062;

    // Metal paperclip front sight
    const sight = new THREE.Mesh(
      new THREE.TorusGeometry(0.022, 0.004, 6, 12, Math.PI),
      mats.metalClip
    );
    sight.position.set(0, 0.075, -0.45);

    // Clothespin hammer / slide
    const clothespin = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.045, 0.12),
      mats.workbenchWood
    );
    clothespin.position.set(0, 0.082, -0.08);

    muzzlePoint.position.set(0, 0.045, -0.56);
    muzzleFlash.position.copy(muzzlePoint.position);

    root.add(body, barrel, barrelRim, grip, tapeWrap, bandL, bandR, sight, clothespin, muzzlePoint, muzzleFlash);
    return { root, muzzlePoint, muzzleFlash, movingPart: clothespin };
  }

  if (weaponId === 'shotgun') {
    // Papier-Schrotflinte (Twin cardboard tubes, wide taped receiver, pump foregrip, paper-roll accent)
    const receiver = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.14, 0.38),
      mats.cardboardStamped
    );
    receiver.position.set(0, -0.01, -0.14);

    const barrelGeo = new THREE.CylinderGeometry(0.036, 0.038, 0.56, 12);
    const barrelL = new THREE.Mesh(barrelGeo, mats.cardboardDark);
    barrelL.rotation.x = Math.PI / 2;
    barrelL.position.set(-0.042, 0.038, -0.44);

    const barrelR = new THREE.Mesh(barrelGeo, mats.cardboardDark);
    barrelR.rotation.x = Math.PI / 2;
    barrelR.position.set(0.042, 0.038, -0.44);

    // Glossy packing tape binding both barrels
    const tapeBandFront = new THREE.Mesh(
      new THREE.BoxGeometry(0.165, 0.085, 0.08),
      mats.packingTapeTan
    );
    tapeBandFront.position.set(0, 0.035, -0.58);

    const pumpGrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.095, 0.2),
      mats.packingTapeYellow
    );
    pumpGrip.position.set(0, -0.035, -0.42);

    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.15, 0.24),
      mats.cardboardBase
    );
    stock.position.set(0, -0.06, 0.12);
    stock.rotation.x = 0.12;

    const redStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.168, 0.025, 0.12),
      mats.markerRed
    );
    redStripe.position.set(0, 0.02, -0.16);

    const frontBead = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 8, 8),
      mats.markerRed
    );
    frontBead.position.set(0, 0.086, -0.68);

    muzzlePoint.position.set(0, 0.038, -0.75);
    muzzleFlash.position.copy(muzzlePoint.position);
    muzzleFlash.scale.setScalar(1.45);

    root.add(
      receiver,
      barrelL,
      barrelR,
      tapeBandFront,
      pumpGrip,
      stock,
      redStripe,
      frontBead,
      muzzlePoint,
      muzzleFlash
    );
    return { root, muzzlePoint, muzzleFlash, movingPart: pumpGrip };
  }

  // Papp-MG (Heavy cardboard receiver, perforated barrel tube, big cylindrical drum mag, side handle, metal sight)
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.17, 0.16, 0.48),
    mats.cardboardBase
  );
  body.position.set(0, 0, -0.18);

  const topFlap = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.024, 0.38),
    mats.packingTapeTan
  );
  topFlap.position.set(0, 0.09, -0.16);

  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.056, 0.44, 10),
    mats.cardboardDark
  );
  shroud.rotation.x = Math.PI / 2;
  shroud.position.set(0, 0.02, -0.54);

  const innerBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.54, 10),
    mats.markerBlack
  );
  innerBarrel.rotation.x = Math.PI / 2;
  innerBarrel.position.set(0, 0.02, -0.58);

  const drumMag = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.14, 14),
    mats.cardboardStamped
  );
  drumMag.rotation.z = Math.PI / 2;
  drumMag.position.set(0, -0.13, -0.28);

  const drumStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.098, 0.035, 14),
    mats.packingTapeYellow
  );
  drumStripe.rotation.z = Math.PI / 2;
  drumStripe.position.set(0, -0.13, -0.28);

  const barrelBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, 0.045, 10),
    mats.markerRed
  );
  barrelBand.rotation.x = Math.PI / 2;
  barrelBand.position.set(0, 0.02, -0.68);

  const carryLoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.008, 6, 12, Math.PI),
    mats.metalClip
  );
  carryLoop.rotation.y = Math.PI / 2;
  carryLoop.position.set(0, 0.1, -0.22);

  muzzlePoint.position.set(0, 0.02, -0.88);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.scale.setScalar(1.15);

  root.add(
    body,
    topFlap,
    shroud,
    innerBarrel,
    drumMag,
    drumStripe,
    barrelBand,
    carryLoop,
    muzzlePoint,
    muzzleFlash
  );
  return { root, muzzlePoint, muzzleFlash, movingPart: drumMag };
}

/**
 * Builds composite 6-11 part procedural cardboard enemies with bottom-center ground pivot,
 * distinct silhouettes, hand-drawn marker faces, and headshot vs body hit zones.
 */
export function createEnemyModel(
  type: EnemyArchetype,
  enemyId: number,
  mats: CardboardMaterialLibrary,
  isBoss = false
): EnemyModelRig {
  const root = new THREE.Group();
  const upperBody = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();

  const hitMeshes: THREE.Mesh[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];

  // Clone main cardboard material per enemy so hit-flash emissive doesn't flash all enemies
  const bodyMat =
    type === 'brute'
      ? mats.cardboardDark.clone()
      : type === 'origami'
      ? mats.cardboardLight.clone()
      : mats.cardboardStamped.clone();
  const faceMat =
    type === 'brute'
      ? mats.enemyFaceBrute.clone()
      : type === 'origami'
      ? mats.enemyFaceOrigami.clone()
      : mats.enemyFaceRunner.clone();
  flashMaterials.push(bodyMat, faceMat);

  const tagMesh = (mesh: THREE.Mesh, zone: 'head' | 'body' | 'armor') => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.enemyId = enemyId;
    mesh.userData.hitZone = zone;
    hitMeshes.push(mesh);
    return mesh;
  };

  // Contact shadow disc grounded at y = 0.02
  const shadowSize = type === 'brute' ? 1.8 : type === 'origami' ? 1.05 : 1.25;
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowSize, shadowSize),
    mats.contactShadow
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  if (type === 'runner') {
    // Karton-Läufer: Classic corrugated shipping-box warrior with flaps & marker antenna
    const legGeo = new THREE.BoxGeometry(0.22, 0.56, 0.24);
    const lLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardDark), 'body');
    lLegMesh.position.y = -0.28;
    leftLeg.position.set(-0.2, 0.56, 0);
    leftLeg.add(lLegMesh);

    const rLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardDark), 'body');
    rLegMesh.position.y = -0.28;
    rightLeg.position.set(0.2, 0.56, 0);
    rightLeg.add(rLegMesh);

    const torso = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.52), bodyMat), 'body');
    torso.position.y = 0.92;
    bodyGroup.add(torso);

    // Packing tape cross-strap on chest
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.11, 0.55),
      mats.packingTapeYellow
    );
    strap.position.y = 0.92;
    bodyGroup.add(strap);

    // Flared cardboard shoulder flaps
    const flapGeo = new THREE.BoxGeometry(0.28, 0.06, 0.44);
    const lFlap = new THREE.Mesh(flapGeo, mats.cardboardLight);
    lFlap.position.set(-0.46, 1.26, 0);
    lFlap.rotation.z = 0.45;
    const rFlap = new THREE.Mesh(flapGeo, mats.cardboardLight);
    rFlap.position.set(0.46, 1.26, 0);
    rFlap.rotation.z = -0.45;
    bodyGroup.add(lFlap, rFlap);

    // Arms + composite mini cardboard rubber-band blaster on right arm
    const armGeo = new THREE.BoxGeometry(0.18, 0.54, 0.18);
    const lArmMesh = tagMesh(new THREE.Mesh(armGeo, bodyMat), 'body');
    lArmMesh.position.y = -0.24;
    leftArm.position.set(-0.5, 1.18, 0);
    leftArm.add(lArmMesh);

    const rArmMesh = tagMesh(new THREE.Mesh(armGeo, bodyMat), 'body');
    rArmMesh.position.y = -0.24;
    rightArm.position.set(0.5, 1.18, 0);
    rightArm.add(rArmMesh);

    // Held miniature cardboard blaster (4 parts: receiver, barrel tube, red rim, yellow rubber-band)
    const gunGroup = new THREE.Group();
    gunGroup.position.set(0.02, -0.44, 0.24);
    const gunBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.14, 0.34),
      mats.cardboardDark
    );
    const gunBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.042, 0.36, 8),
      mats.cardboardLight
    );
    gunBarrel.rotation.x = Math.PI / 2;
    gunBarrel.position.set(0, 0.03, 0.24);
    const gunRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.01, 6, 10),
      mats.markerRed
    );
    gunRim.position.set(0, 0.03, 0.42);
    const gunTape = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.05, 0.11),
      mats.packingTapeYellow
    );
    gunTape.position.set(0, 0.01, 0.03);
    gunGroup.add(gunBody, gunBarrel, gunRim, gunTape);
    rightArm.add(gunGroup);

    // Cube head with marker face on +Z front
    const headMats = [bodyMat, bodyMat, bodyMat, bodyMat, faceMat, bodyMat];
    const headMesh = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.52), headMats), 'head');
    headMesh.position.y = 0.26;
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6),
      mats.markerRed
    );
    antenna.position.set(0.12, 0.62, 0);
    const antennaTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 8),
      mats.markerRed
    );
    antennaTip.position.set(0.12, 0.75, 0);
    headGroup.position.set(0, 1.28, 0);
    headGroup.add(headMesh, antenna, antennaTip);
  } else if (type === 'origami') {
    // Origami-Flitzer: Agile folded pyramid body with swept paper-plane wings
    const legGeo = new THREE.BoxGeometry(0.14, 0.48, 0.16);
    const lLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardBase), 'body');
    lLegMesh.position.y = -0.24;
    leftLeg.position.set(-0.14, 0.48, 0);
    leftLeg.add(lLegMesh);

    const rLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardBase), 'body');
    rLegMesh.position.y = -0.24;
    rightLeg.position.set(0.14, 0.48, 0);
    rightLeg.add(rLegMesh);

    const torso = tagMesh(new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.72, 4), bodyMat), 'body');
    torso.rotation.y = Math.PI / 4;
    torso.position.y = 0.82;
    bodyGroup.add(torso);

    // Swept folded wings
    const wingGeo = new THREE.BoxGeometry(0.56, 0.04, 0.28);
    const lWing = new THREE.Mesh(wingGeo, mats.paperWhite);
    lWing.position.set(-0.36, 0.92, -0.14);
    lWing.rotation.set(0.15, 0.35, 0.4);
    const rWing = new THREE.Mesh(wingGeo, mats.paperWhite);
    rWing.position.set(0.36, 0.92, -0.14);
    rWing.rotation.set(0.15, -0.35, -0.4);
    bodyGroup.add(lWing, rWing);

    // Blade-like folded arms
    const armGeo = new THREE.BoxGeometry(0.12, 0.44, 0.18);
    const lArmMesh = tagMesh(new THREE.Mesh(armGeo, mats.paperWhite), 'body');
    lArmMesh.position.y = -0.2;
    leftArm.position.set(-0.34, 0.98, 0.06);
    leftArm.add(lArmMesh);

    const rArmMesh = tagMesh(new THREE.Mesh(armGeo, mats.paperWhite), 'body');
    rArmMesh.position.y = -0.2;
    rightArm.position.set(0.34, 0.98, 0.06);
    rightArm.add(rArmMesh);

    // Tilted diamond head
    const headMats = [bodyMat, bodyMat, bodyMat, bodyMat, faceMat, bodyMat];
    const headMesh = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), headMats), 'head');
    headMesh.position.y = 0.22;
    const crest = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.24, 3),
      mats.packingTapeYellow
    );
    crest.position.set(0, 0.52, 0);
    headGroup.position.set(0, 1.12, 0.04);
    headGroup.add(headMesh, crest);
  } else {
    // Paket-Brummer: Heavy double-wall moving box tank with cardboard tube launcher
    const legGeo = new THREE.BoxGeometry(0.34, 0.62, 0.36);
    const lLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardDark), 'body');
    lLegMesh.position.y = -0.31;
    leftLeg.position.set(-0.3, 0.62, 0);
    leftLeg.add(lLegMesh);

    const rLegMesh = tagMesh(new THREE.Mesh(legGeo, mats.cardboardDark), 'body');
    rLegMesh.position.y = -0.31;
    rightLeg.position.set(0.3, 0.62, 0);
    rightLeg.add(rLegMesh);

    const torso = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.02, 0.84), bodyMat), 'body');
    torso.position.y = 1.12;
    bodyGroup.add(torso);

    // Corner reinforcement tape brackets
    const armorBelt = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.18, 0.9),
      mats.packingTapeTan
    );
    armorBelt.position.y = 0.85;
    const redWarningPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.26, 0.06),
      mats.markerRed
    );
    redWarningPlate.position.set(0, 1.24, 0.44);
    bodyGroup.add(armorBelt, redWarningPlate);

    // Left shield-flap arm
    const lArmMesh = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.74, 0.56), mats.cardboardStamped), 'body');
    lArmMesh.position.set(-0.08, -0.32, 0.1);
    leftArm.position.set(-0.7, 1.44, 0);
    leftArm.add(lArmMesh);

    // Right cardboard cannon tube arm
    const cannonTube = tagMesh(
      new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.85, 10), mats.cardboardBase),
      'body'
    );
    cannonTube.rotation.x = Math.PI / 2;
    cannonTube.position.set(0.05, -0.18, 0.34);
    const cannonRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.025, 8, 12),
      mats.packingTapeYellow
    );
    cannonRim.position.set(0.05, -0.18, 0.76);
    rightArm.position.set(0.7, 1.44, 0);
    rightArm.add(cannonTube, cannonRim);

    // Armored head box
    const headMats = [bodyMat, bodyMat, bodyMat, bodyMat, faceMat, bodyMat];
    const headMesh = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.56, 0.62), headMats), 'head');
    headMesh.position.y = 0.28;
    const crownFlapL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.58), mats.cardboardLight);
    crownFlapL.position.set(-0.24, 0.6, 0);
    crownFlapL.rotation.z = 0.38;
    const crownFlapR = crownFlapL.clone();
    crownFlapR.position.x = 0.24;
    crownFlapR.rotation.z = -0.38;
    headGroup.position.set(0, 1.64, 0);
    headGroup.add(headMesh, crownFlapL, crownFlapR);
  }

  // Boss golden packing-tape crown + composite detachable Paketband-Panzerung (Phase 1 armor)
  let bossArmorGroup: THREE.Group | undefined;
  if (isBoss) {
    const crownBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.28, 0.2, 6),
      mats.packingTapeYellow
    );
    crownBase.position.set(0, 0.7, 0);
    headGroup.add(crownBase);

    bossArmorGroup = new THREE.Group();
    const chestPlate = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.88, 0.16), mats.packingTapeYellow),
      'armor'
    );
    chestPlate.position.set(0, 1.14, 0.48);

    const chestTrim = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.19), mats.markerRed),
      'armor'
    );
    chestTrim.position.set(0, 1.44, 0.48);

    const backPlate = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.82, 0.14), mats.packingTapeTan),
      'armor'
    );
    backPlate.position.set(0, 1.14, -0.46);

    const leftPauldron = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.96), mats.packingTapeYellow),
      'armor'
    );
    leftPauldron.position.set(-0.76, 1.56, 0);
    leftPauldron.rotation.z = 0.26;

    const rightPauldron = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.96), mats.packingTapeYellow),
      'armor'
    );
    rightPauldron.position.set(0.76, 1.56, 0);
    rightPauldron.rotation.z = -0.26;

    const sideBeltL = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.74, 0.92), mats.packingTapeTan),
      'armor'
    );
    sideBeltL.position.set(-0.62, 1.12, 0);

    const sideBeltR = tagMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.74, 0.92), mats.packingTapeTan),
      'armor'
    );
    sideBeltR.position.set(0.62, 1.12, 0);

    bossArmorGroup.add(
      chestPlate,
      chestTrim,
      backPlate,
      leftPauldron,
      rightPauldron,
      sideBeltL,
      sideBeltR
    );
    bodyGroup.add(bossArmorGroup);

    root.scale.setScalar(1.26);
  }

  // Diegetic floating craft health bar above enemy (hidden until damaged)
  const hpBarGroup = new THREE.Group();
  const barY = type === 'brute' ? 2.58 : type === 'origami' ? 1.85 : 2.15;
  hpBarGroup.position.set(0, barY, 0);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x1a140f, side: THREE.DoubleSide })
  );
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.06),
    new THREE.MeshBasicMaterial({ color: isBoss ? 0xeab308 : 0xef4444, side: THREE.DoubleSide })
  );
  hpBarFill.position.z = 0.006;
  hpBarGroup.add(hpBg, hpBarFill);
  hpBarGroup.visible = false;

  // Diegetic hand-cut craft-paper detection indicator ('?' suspicion/search + '!' alert)
  const markerAssets = getDetectionMarkerAssets();
  const baseAlertY = barY + 0.38;
  const alertMarker = new THREE.Group();
  alertMarker.position.set(0, baseAlertY, 0);

  const suspicionCard = new THREE.Mesh(markerAssets.cardGeo, markerAssets.suspicionMat);
  suspicionCard.visible = false;

  const searchCard = new THREE.Mesh(markerAssets.cardGeo, markerAssets.searchMat);
  searchCard.visible = false;

  const alertCard = new THREE.Mesh(markerAssets.cardGeo, markerAssets.alertMat);
  alertCard.visible = false;

  const suspicionBarGroup = new THREE.Group();
  suspicionBarGroup.position.set(0, -0.27, 0);
  const suspicionBarBg = new THREE.Mesh(markerAssets.barBgGeo, markerAssets.barBgMat);
  const suspicionBarFill = new THREE.Mesh(markerAssets.barFillGeo, markerAssets.barFillMat);
  suspicionBarFill.position.z = 0.005;
  suspicionBarGroup.add(suspicionBarBg, suspicionBarFill);
  suspicionBarGroup.visible = false;

  alertMarker.add(suspicionCard, searchCard, alertCard, suspicionBarGroup);
  alertMarker.visible = false;

  // Group torso, head & arms under upperBody so cover-crouch lowers head & hitboxes behind crates!
  upperBody.add(bodyGroup, headGroup, leftArm, rightArm);
  root.add(upperBody, leftLeg, rightLeg, hpBarGroup, alertMarker);

  return {
    root,
    upperBody,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    hitMeshes,
    flashMaterials,
    hpBarFill,
    hpBarGroup,
    baseBarY: barY,
    baseAlertY,
    alertMarker,
    suspicionCard,
    searchCard,
    alertCard,
    suspicionBarGroup,
    suspicionBarFill,
    bossArmorGroup,
  };
}

/**
 * Builds a composite crumpled Knall-Papierknäuel (newspaper core + crossed red marker-tape bands)
 * thrown by Paket-Brummer & Boss in a high arc to flush players out of cover.
 */
export function createPaperBombModel(mats: CardboardMaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.newspaper);
  core.castShadow = true;

  const bandA = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 6, 12), mats.markerRed);
  const bandB = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 6, 12), mats.packingTapeYellow);
  bandB.rotation.y = Math.PI / 2;

  const fuseStub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.14, 6), mats.markerRed);
  fuseStub.position.y = 0.24;

  group.add(core, bandA, bandB, fuseStub);
  return group;
}

export function createPickupModel(
  kind: 'medkit' | 'ammo',
  mats: CardboardMaterialLibrary
): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'medkit') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.36, 0.42),
      mats.medkitWhite
    );
    box.castShadow = true;

    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.09, 0.45),
      mats.medkitCross
    );
    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.24, 0.45),
      mats.medkitCross
    );
    const tapeTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.06, 0.14),
      mats.packingTapeYellow
    );
    tapeTop.position.y = 0.16;

    group.add(box, crossH, crossV, tapeTop);
  } else {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.38, 0.46),
      mats.cardboardStamped
    );
    crate.castShadow = true;

    const strap1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.4, 0.09),
      mats.ammoAccent
    );
    strap1.position.z = 0.1;
    const strap2 = strap1.clone();
    strap2.position.z = -0.1;

    const roll1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.22, 8),
      mats.paperWhite
    );
    roll1.position.set(-0.12, 0.24, 0);
    const roll2 = roll1.clone();
    roll2.position.x = 0.12;

    group.add(crate, strap1, strap2, roll1, roll2);
  }

  return group;
}

/**
 * Hand-crafted 3D Papp-Taler coin dropped by defeated enemies:
 * corrugated kraft-cardboard disc wrapped with a golden-yellow packing-tape rim
 * and a raised red/gold star emblem on both faces.
 */
export function createCoinPickupModel(
  mats: CardboardMaterialLibrary,
  isLarge = false
): THREE.Group {
  const group = new THREE.Group();
  const radius = isLarge ? 0.24 : 0.18;
  const thickness = isLarge ? 0.065 : 0.05;

  // Upright circular cardboard token
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, thickness, 16),
    mats.packingTapeYellow
  );
  disc.rotation.x = Math.PI / 2;
  disc.castShadow = true;

  // Kraft inner face medallion on front & back
  const innerFront = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.76, radius * 0.76, thickness + 0.012, 14),
    mats.cardboardLight
  );
  innerFront.rotation.x = Math.PI / 2;

  // Rim ring accent
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.96, 0.022, 6, 16),
    mats.ammoAccent
  );

  // Hand-cut diamond/star emblem on both sides
  const emblemGeo = new THREE.BoxGeometry(radius * 0.62, radius * 0.62, thickness + 0.024);
  const emblemA = new THREE.Mesh(emblemGeo, isLarge ? mats.markerRed : mats.packingTapeYellow);
  emblemA.rotation.z = Math.PI / 4;

  const emblemB = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.62, radius * 0.62, thickness + 0.022),
    isLarge ? mats.markerRed : mats.packingTapeYellow
  );

  group.add(disc, innerFront, rim, emblemA, emblemB);
  return group;
}
