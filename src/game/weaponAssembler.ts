import * as THREE from 'three';
import { CardboardMaterialLibrary } from './textures';
import {
  BarrelId,
  getBarrelMeta,
  getFinishMeta,
  getMuzzleMeta,
  getReceiverMeta,
  GripId,
  MagazineId,
  MuzzleId,
  RailAccId,
  ReceiverId,
  SightId,
  SnapSocketId,
  WeaponBlueprint,
} from './weaponCatalog';

export interface SocketAnchor {
  id: SnapSocketId;
  basePosition: THREE.Vector3;
  explodeDir: THREE.Vector3;
}

export interface AssembledWeapon {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Group;
  adsOffset: THREE.Vector3;
  sockets: Record<SnapSocketId, SocketAnchor>;
  partGroups: Record<SnapSocketId | 'receiver', THREE.Group>;
  spinningParts: THREE.Object3D[];
  dispose: () => void;
}

interface FinishMatSet {
  body: THREE.MeshStandardMaterial;
  bodyDark: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  owned: THREE.Material[];
}

function createFinishMaterials(
  blueprint: WeaponBlueprint,
  mats: CardboardMaterialLibrary
): FinishMatSet {
  const finish = getFinishMeta(blueprint.finish);
  const owned: THREE.Material[] = [];

  const body = (finish.useNewspaper ? mats.newspaper : mats.cardboardBase).clone();
  body.color.setHex(finish.tintColor);
  owned.push(body);

  const bodyDark = (finish.useNewspaper ? mats.cardboardLight : mats.cardboardDark).clone();
  bodyDark.color.setHex(finish.tintColor);
  if (!finish.useNewspaper) {
    bodyDark.color.multiplyScalar(0.84);
  }
  owned.push(bodyDark);

  const accent = mats.packingTapeYellow.clone();
  accent.color.setHex(finish.accentColor);
  owned.push(accent);

  return { body, bodyDark, accent, owned };
}

function createMuzzleStar(): THREE.Group {
  const starGroup = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
  });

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
  p2.scale.setScalar(0.66);
  p2.position.z = -0.008;
  p2.rotation.z = 0.4;

  const p3 = new THREE.Mesh(geo, flashMat);
  p3.rotation.y = Math.PI / 2;
  p3.scale.setScalar(0.82);

  starGroup.add(p1, p2, p3);
  starGroup.visible = false;
  return starGroup;
}

// ==================== Part Builders ====================

function buildReceiverGroup(
  id: ReceiverId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const g = new THREE.Group();

  if (id === 'standard_box') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.135, 0.42), f.body);
    body.position.set(0, 0, -0.1);

    const tapeBand = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.052, 0.15), f.accent);
    tapeBand.position.set(0, 0.01, -0.14);

    // Side rubber bands along receiver
    const bandGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.34, 8);
    const bandL = new THREE.Mesh(bandGeo, mats.rubberBand);
    bandL.rotation.x = Math.PI / 2;
    bandL.position.set(-0.06, 0.036, -0.13);
    const bandR = bandL.clone();
    bandR.position.x = 0.06;

    const clothespin = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.026, 0.1), mats.workbenchWood);
    clothespin.position.set(0, 0.072, -0.02);

    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.24), f.bodyDark);
    railTop.position.set(0, 0.07, -0.16);

    g.add(body, tapeBand, bandL, bandR, clothespin, railTop);
  } else if (id === 'heavy_parcel') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.155, 0.44), f.body);
    body.position.set(0, 0.005, -0.1);

    // Reinforced taped corners & shipping stripe
    const sidePlateL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.11, 0.32), f.bodyDark);
    sidePlateL.position.set(-0.086, 0.005, -0.11);
    const sidePlateR = sidePlateL.clone();
    sidePlateR.position.x = 0.086;

    const topSeam = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.02, 0.38), mats.packingTapeTan);
    topSeam.position.set(0, 0.08, -0.1);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.174, 0.028, 0.11), f.accent);
    stripe.position.set(0, 0.025, -0.16);

    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.022, 0.085), mats.markerRed);
    latch.position.set(0, 0.085, -0.02);

    g.add(body, sidePlateL, sidePlateR, topSeam, stripe, latch);
  } else if (id === 'tape_dispenser') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.16, 0.48), f.body);
    body.position.set(0, 0.004, -0.12);

    const topLid = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.4), mats.packingTapeTan);
    topLid.position.set(0, 0.087, -0.12);

    // Tape dispenser serrated metal cutter ridge on front top
    const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.026), mats.metalClip);
    teeth.position.set(0, 0.094, -0.31);

    // Side tension spool wheels
    const wheelGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.024, 12);
    const wheelL = new THREE.Mesh(wheelGeo, f.accent);
    wheelL.rotation.z = Math.PI / 2;
    wheelL.position.set(-0.092, 0.01, -0.08);
    const wheelR = wheelL.clone();
    wheelR.position.x = 0.092;

    // Compact rear sling loop mounted on back face so top sightline stays 100% clear
    const handleLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.006, 6, 14, Math.PI),
      mats.metalClip
    );
    handleLoop.rotation.y = Math.PI / 2;
    handleLoop.rotation.z = -Math.PI / 2;
    handleLoop.position.set(0, 0.032, 0.12);

    g.add(body, topLid, teeth, wheelL, wheelR, handleLoop);
  } else {
    // origami_frame: Sleek angular folded cardboard chassis
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.12, 0.5), f.body);
    core.position.set(0, 0.005, -0.12);

    const ridgeGeo = new THREE.CylinderGeometry(0.036, 0.055, 0.46, 4);
    const topRidge = new THREE.Mesh(ridgeGeo, f.bodyDark);
    topRidge.rotation.x = Math.PI / 2;
    topRidge.rotation.z = Math.PI / 4;
    topRidge.scale.set(1.25, 1, 0.55);
    topRidge.position.set(0, 0.062, -0.14);

    const accentWrap = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.028, 0.22), f.accent);
    accentWrap.position.set(0, 0.018, -0.2);

    const rearPin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8), mats.metalClip);
    rearPin.rotation.z = Math.PI / 2;
    rearPin.position.set(0, 0.02, 0.09);

    g.add(core, topRidge, accentWrap, rearPin);
  }

  return g;
}

function buildBarrelGroup(
  id: BarrelId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary,
  spinningParts: THREE.Object3D[]
): THREE.Group {
  const g = new THREE.Group();
  const len = getBarrelMeta(id).length;

  if (id === 'paper_tube') {
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.035, len, 12),
      mats.cardboardLight
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.z = -len / 2;

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.055, 12),
      f.accent
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.04;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.007, 8, 14), mats.markerRed);
    rim.position.z = -len + 0.008;

    g.add(tube, collar, rim);
  } else if (id === 'double_shotgun') {
    const tubeGeo = new THREE.CylinderGeometry(0.034, 0.036, len, 12);
    const tubeL = new THREE.Mesh(tubeGeo, f.bodyDark);
    tubeL.rotation.x = Math.PI / 2;
    tubeL.position.set(-0.039, 0, -len / 2);

    const tubeR = new THREE.Mesh(tubeGeo, f.bodyDark);
    tubeR.rotation.x = Math.PI / 2;
    tubeR.position.set(0.039, 0, -len / 2);

    const bandFront = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.078, 0.065), mats.packingTapeTan);
    bandFront.position.set(0, 0, -len * 0.72);

    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.078, 0.16), f.accent);
    pump.position.set(0, -0.045, -len * 0.38);

    g.add(tubeL, tubeR, bandFront, pump);
  } else if (id === 'sniper_telescope') {
    // Stepped telescoping cardboard tubes + reinforcing tape rings
    const rearTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.042, len * 0.52, 12),
      f.bodyDark
    );
    rearTube.rotation.x = Math.PI / 2;
    rearTube.position.z = -len * 0.26;

    const frontTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.03, len * 0.52, 12),
      mats.cardboardLight
    );
    frontTube.rotation.x = Math.PI / 2;
    frontTube.position.z = -len * 0.74;

    const ring1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), f.accent);
    ring1.rotation.x = Math.PI / 2;
    ring1.position.z = -len * 0.5;

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.032, len * 0.42), f.body);
    shroud.position.set(0, -0.035, -len * 0.24);

    g.add(rearTube, frontTube, ring1, shroud);
  } else if (id === 'gatling_quad') {
    const rotor = new THREE.Group();
    const pipeGeo = new THREE.CylinderGeometry(0.017, 0.017, len, 8);
    const offsets: Array<[number, number]> = [
      [-0.025, 0.025],
      [0.025, 0.025],
      [-0.025, -0.025],
      [0.025, -0.025],
    ];
    offsets.forEach(([ox, oy]) => {
      const pipe = new THREE.Mesh(pipeGeo, f.bodyDark);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ox, oy, -len / 2);
      rotor.add(pipe);
    });

    const clamp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.028, 12), f.accent);
    clamp1.rotation.x = Math.PI / 2;
    clamp1.position.z = -len * 0.35;

    const clamp2 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.032, 12), mats.markerRed);
    clamp2.rotation.x = Math.PI / 2;
    clamp2.position.z = -len * 0.82;

    rotor.add(clamp1, clamp2);
    spinningParts.push(rotor);

    const mountRing = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.05, 12), f.body);
    mountRing.rotation.x = Math.PI / 2;
    mountRing.position.z = -0.03;

    g.add(mountRing, rotor);
  } else {
    // stubby_roll
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.044, len, 12),
      f.bodyDark
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.z = -len / 2;

    const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.065, 12), f.accent);
    tape.rotation.x = Math.PI / 2;
    tape.position.z = -len * 0.45;

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, len + 0.01, 10), mats.markerBlack);
    inner.rotation.x = Math.PI / 2;
    inner.position.z = -len / 2;

    g.add(tube, tape, inner);
  }

  return g;
}

function buildMuzzleGroup(
  id: MuzzleId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const g = new THREE.Group();
  if (id === 'none') return g;

  if (id === 'funnel_cone') {
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.034, 0.14, 12, 1, true),
      f.body
    );
    cone.material = cone.material.clone();
    cone.material.side = THREE.DoubleSide;
    cone.rotation.x = Math.PI / 2;
    cone.position.z = -0.07;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 8, 14), f.accent);
    rim.position.z = -0.14;
    g.add(cone, rim);
  } else if (id === 'tp_silencer') {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.19, 14),
      mats.paperWhite
    );
    can.rotation.x = Math.PI / 2;
    can.position.z = -0.095;

    const wrap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.032, 14), f.accent);
    wrap1.rotation.x = Math.PI / 2;
    wrap1.position.z = -0.04;
    const wrap2 = wrap1.clone();
    wrap2.position.z = -0.15;

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10), mats.markerBlack);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = -0.19;

    g.add(can, wrap1, wrap2, cap);
  } else if (id === 'tape_comp') {
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.068, 0.12), f.bodyDark);
    block.position.z = -0.06;

    const slotL = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.02, 0.022), mats.markerBlack);
    slotL.position.set(0, 0.006, -0.04);
    const slotR = slotL.clone();
    slotR.position.z = -0.085;

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.016, 0.115), f.accent);
    strip.position.set(0, -0.03, -0.06);

    g.add(block, slotL, slotR, strip);
  } else if (id === 'staple_spike') {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 10), f.bodyDark);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.025;

    // 4 protruding metal staple prongs
    const prongGeo = new THREE.BoxGeometry(0.012, 0.012, 0.12);
    const dirs: Array<[number, number]> = [
      [0, 0.04],
      [0, -0.04],
      [0.04, 0],
      [-0.04, 0],
    ];
    dirs.forEach(([dx, dy]) => {
      const prong = new THREE.Mesh(prongGeo, mats.metalClip);
      prong.position.set(dx, dy, -0.08);
      g.add(prong);
    });

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 6, 12), mats.markerRed);
    band.position.z = -0.03;
    g.add(collar, band);
  }

  return g;
}

function buildMagazineGroup(
  id: MagazineId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary,
  spinningParts: THREE.Object3D[]
): THREE.Group {
  const g = new THREE.Group();

  if (id === 'cardboard_box') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.15, 0.095), f.bodyDark);
    box.position.set(0, -0.075, 0);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.03, 0.1), f.accent);
    tape.position.set(0, -0.12, 0);
    g.add(box, tape);
  } else if (id === 'tape_drum') {
    const drumPivot = new THREE.Group();
    drumPivot.position.set(0, -0.088, 0);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.096, 0.12, 16), mats.cardboardStamped);
    drum.rotation.z = Math.PI / 2;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.099, 0.099, 0.032, 16), f.accent);
    stripe.rotation.z = Math.PI / 2;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.132, 12), mats.markerBlack);
    core.rotation.z = Math.PI / 2;

    drumPivot.add(drum, stripe, core);
    spinningParts.push(drumPivot);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.055, 0.085), f.bodyDark);
    neck.position.set(0, -0.025, 0);
    g.add(neck, drumPivot);
  } else if (id === 'extended_strip') {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.12, 0.088), f.bodyDark);
    upper.position.set(0, -0.06, 0);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.14, 0.084), f.body);
    lower.position.set(0, -0.17, -0.028);
    lower.rotation.x = 0.24;

    const band = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.032, 0.092), f.accent);
    band.position.set(0, -0.14, -0.015);
    band.rotation.x = 0.18;

    g.add(upper, lower, band);
  } else if (id === 'rubber_spool') {
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 14), mats.workbenchWood);
    spool.rotation.z = Math.PI / 2;
    spool.position.set(0, -0.055, 0);

    const rubberWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.055, 14), mats.rubberBand);
    rubberWrap.rotation.z = Math.PI / 2;
    rubberWrap.position.set(0, -0.055, 0);

    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.022, 0.05), mats.metalClip);
    clip.position.set(0, -0.012, 0);

    g.add(spool, rubberWrap, clip);
  } else {
    // paper_cup: Angled paper-cup hopper filled with crumpled newspaper balls
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.044, 0.13, 12), mats.paperWhite);
    cup.position.set(0, -0.068, 0);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.054, 0.03, 12), mats.markerRed);
    band.position.set(0, -0.05, 0);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.008, 6, 12), f.accent);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, -0.005, 0);

    g.add(cup, band, rim);
  }

  return g;
}

function buildSightGroup(
  id: SightId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const g = new THREE.Group();
  if (id === 'none') return g;

  if (id === 'paperclip_iron') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.016, 0.068), f.bodyDark);
    base.position.set(0, 0.008, 0);

    // Tall open paperclip wire frame: straight side posts + high arch well above the center sightline
    const wireLegGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.03, 8);
    const legL = new THREE.Mesh(wireLegGeo, mats.metalClip);
    legL.position.set(-0.031, 0.031, -0.012);
    const legR = legL.clone();
    legR.position.x = 0.031;

    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(0.031, 0.0028, 8, 22, Math.PI),
      mats.metalClip
    );
    loop.position.set(0, 0.046, -0.012);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0024, 0.028, 6), mats.markerRed);
    post.position.set(0, 0.03, -0.012);

    const dotMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    f.owned.push(dotMat);
    const tipBead = new THREE.Mesh(new THREE.SphereGeometry(0.0023, 6, 6), dotMat);
    tipBead.position.set(0, 0.045, -0.012);

    g.add(base, legL, legR, loop, post, tipBead);
  } else if (id === 'cardboard_reflex') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.016, 0.092), f.bodyDark);
    base.position.set(0, 0.008, 0);

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.068, 0.056), f.body);
    sideL.position.set(-0.036, 0.05, 0);
    const sideR = sideL.clone();
    sideR.position.x = 0.036;

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.01, 0.056), f.accent);
    topBar.position.set(0, 0.086, 0);

    // Crisp central red dot + subtle inner cardboard reference ticks
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    f.owned.push(dotMat);
    const redDot = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 8), dotMat);
    redDot.position.set(0, 0.05, 0);

    const tickH = new THREE.BoxGeometry(0.009, 0.0018, 0.002);
    const tickL = new THREE.Mesh(tickH, mats.markerBlack);
    tickL.position.set(-0.026, 0.05, 0);
    const tickR = tickL.clone();
    tickR.position.x = 0.026;
    const tickB = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.009, 0.002), mats.markerBlack);
    tickB.position.set(0, 0.021, 0);

    g.add(base, sideL, sideR, topBar, redDot, tickL, tickR, tickB);
  } else if (id === 'tp_scope') {
    // Truly hollow, see-through cardboard toilet-paper scope with inner walls & thread crosshair
    const scopeY = 0.062;

    // Low support mounts tucked neatly beneath the tube so they never intrude into the bore
    const mount1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.026), f.bodyDark);
    mount1.position.set(0, 0.013, 0.032);
    const mount2 = mount1.clone();
    mount2.position.z = -0.105;

    const innerTubeMat = f.bodyDark.clone();
    innerTubeMat.color.multiplyScalar(0.56);
    innerTubeMat.side = THREE.BackSide;
    f.owned.push(innerTubeMat);

    // Main hollow cardboard tube (z from +0.06 rear to -0.15 front, center -0.045)
    const outerTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.039, 0.21, 20, 1, true),
      mats.cardboardLight
    );
    outerTube.rotation.x = Math.PI / 2;
    outerTube.position.set(0, scopeY, -0.045);

    const innerTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0345, 0.0335, 0.21, 20, 1, true),
      innerTubeMat
    );
    innerTube.rotation.x = Math.PI / 2;
    innerTube.position.set(0, scopeY, -0.045);

    // Rear eyepiece wall thickness ring (facing +Z toward camera)
    const rearRim = new THREE.Mesh(new THREE.RingGeometry(0.0345, 0.04, 20), f.bodyDark);
    rearRim.position.set(0, scopeY, 0.06);

    // Front flared objective bell (hollow, z from -0.15 to -0.205, center -0.1775)
    const outerBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.046, 0.055, 20, 1, true),
      f.bodyDark
    );
    outerBell.rotation.x = Math.PI / 2;
    outerBell.position.set(0, scopeY, -0.1775);

    const innerBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0335, 0.0405, 0.055, 20, 1, true),
      innerTubeMat
    );
    innerBell.rotation.x = Math.PI / 2;
    innerBell.position.set(0, scopeY, -0.1775);

    const frontRim = new THREE.Mesh(new THREE.RingGeometry(0.0405, 0.046, 20), f.bodyDark);
    frontRim.position.set(0, scopeY, -0.205);
    frontRim.rotation.y = Math.PI;

    // Hollow outer packing-tape band around center of roll
    const tapeRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0412, 0.0412, 0.036, 20, 1, true),
      f.accent
    );
    tapeRing.rotation.x = Math.PI / 2;
    tapeRing.position.set(0, scopeY, -0.045);

    // Subtle translucent glass tint at the objective end (does not block sightline!)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    f.owned.push(glassMat);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0395, 18), glassMat);
    lens.position.set(0, scopeY, -0.198);

    // Hand-strung 3D crosshair threads + tiny red marker center dot inside the hollow bore
    const wireZ = -0.145;
    const hWireGeo = new THREE.BoxGeometry(0.026, 0.0011, 0.0011);
    const wireL = new THREE.Mesh(hWireGeo, mats.markerBlack);
    wireL.position.set(-0.02, scopeY, wireZ);
    const wireR = wireL.clone();
    wireR.position.x = 0.02;

    const vWireGeo = new THREE.BoxGeometry(0.0011, 0.026, 0.0011);
    const wireT = new THREE.Mesh(vWireGeo, mats.markerBlack);
    wireT.position.set(0, scopeY + 0.02, wireZ);
    const wireB = wireT.clone();
    wireB.position.y = scopeY - 0.02;

    const dotMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    f.owned.push(dotMat);
    const centerDot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 8), dotMat);
    centerDot.position.set(0, scopeY, wireZ);

    g.add(
      mount1,
      mount2,
      outerTube,
      innerTube,
      rearRim,
      outerBell,
      innerBell,
      frontRim,
      tapeRing,
      lens,
      wireL,
      wireR,
      wireT,
      wireB,
      centerDot
    );
  } else if (id === 'marker_laser') {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.086), f.bodyDark);
    bracket.position.set(0, 0.008, 0);

    const markerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 10), mats.paperWhite);
    markerBody.rotation.x = Math.PI / 2;
    markerBody.position.set(0, 0.03, -0.01);

    const markerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.042, 10), mats.markerRed);
    markerCap.rotation.x = Math.PI / 2;
    markerCap.position.set(0, 0.03, -0.088);

    // Subtle glowing laser beam forward
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65 });
    f.owned.push(beamMat);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1.4, 6), beamMat);
    beam.rotation.x = Math.PI / 2;
    beam.position.set(0, 0.03, -0.8);

    g.add(bracket, markerBody, markerCap, beam);
  }

  return g;
}

function buildGripGroup(
  id: GripId,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const g = new THREE.Group();

  const baseHandle = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.175, 0.095), f.bodyDark);
  baseHandle.position.set(0, -0.072, 0.02);
  baseHandle.rotation.x = 0.24;
  g.add(baseHandle);

  if (id === 'tape_wrap_grip') {
    const wrap1 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.102), f.accent);
    wrap1.position.set(0, -0.055, 0.016);
    wrap1.rotation.x = 0.24;
    const wrap2 = wrap1.clone();
    wrap2.position.set(0, -0.108, 0.03);
    g.add(wrap1, wrap2);
  } else if (id === 'folding_stock') {
    const topStrut = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.26), f.body);
    topStrut.position.set(0, 0.032, 0.17);

    const diagStrut = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.032, 0.24), f.bodyDark);
    diagStrut.position.set(0, -0.038, 0.17);
    diagStrut.rotation.x = 0.34;

    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.16, 0.042), f.accent);
    buttPlate.position.set(0, -0.012, 0.3);

    g.add(topStrut, diagStrut, buttPlate);
  } else if (id === 'clothespin_grip') {
    const peg1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.038), mats.workbenchWood);
    peg1.position.set(0, -0.075, -0.028);
    peg1.rotation.x = 0.24;

    const spring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12), mats.metalClip);
    spring.rotation.y = Math.PI / 2;
    spring.position.set(0, -0.04, -0.032);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.02, 0.09), f.accent);
    guard.position.set(0, -0.04, -0.075);

    g.add(peg1, spring, guard);
  } else if (id === 'ruler_stock') {
    // Heavy wooden craft ruler stock + cardboard cheek rest
    const rulerBar = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.076, 0.34), mats.workbenchWood);
    rulerBar.position.set(0, 0.016, 0.2);

    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.056, 0.16), f.body);
    cheek.position.set(0, 0.048, 0.18);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.155, 0.038), mats.markerBlack);
    pad.position.set(0, -0.004, 0.37);

    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.084, 0.042), f.accent);
    tape.position.set(0, 0.018, 0.09);

    g.add(rulerBar, cheek, pad, tape);
  }

  return g;
}

function buildRailAccessoryGroup(
  id: RailAccId,
  side: -1 | 1,
  f: FinishMatSet,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const g = new THREE.Group();
  if (id === 'none') return g;

  if (id === 'glue_booster') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 10), mats.packingTapeYellow);
    body.rotation.x = Math.PI / 2;
    body.position.set(side * 0.028, 0, 0);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.035, 10), mats.markerRed);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(side * 0.028, 0, -0.08);

    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 10), mats.markerBlack);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(side * 0.028, 0, 0.075);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.056, 0.028), mats.packingTapeTan);
    strap.position.set(side * 0.018, 0, 0);

    g.add(body, cap, dial, strap);
  } else if (id === 'rubber_bundle') {
    const holder = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.068, 0.11), f.bodyDark);
    holder.position.set(side * 0.014, 0, 0);

    for (let i = -1; i <= 1; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 12), mats.rubberBand);
      band.rotation.y = Math.PI / 2;
      band.position.set(side * 0.028, 0, i * 0.026);
      g.add(band);
    }
    g.add(holder);
  } else if (id === 'origami_wing') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.14), mats.paperWhite);
    fin.position.set(side * 0.054, 0.01, 0.01);
    fin.rotation.z = side * 0.28;
    fin.rotation.y = -side * 0.25;

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.015, 0.03), f.accent);
    stripe.position.set(side * 0.05, 0.012, -0.01);
    stripe.rotation.z = side * 0.28;
    stripe.rotation.y = -side * 0.25;

    g.add(fin, stripe);
  } else if (id === 'mini_tape_roll') {
    const roll = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 8, 16), f.accent);
    roll.rotation.y = Math.PI / 2;
    roll.position.set(side * 0.026, 0, 0);

    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), mats.cardboardLight);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(side * 0.016, 0, 0);

    g.add(roll, peg);
  } else if (id === 'clip_charm') {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.02, 0.045), f.bodyDark);
    pin.position.set(side * 0.014, 0.01, 0);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 6, 14), mats.metalClip);
    ring.position.set(side * 0.032, -0.018, 0);

    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.046, 0.032), mats.markerRed);
    tag.position.set(side * 0.032, -0.054, 0);

    g.add(pin, ring, tag);
  }

  return g;
}

// ==================== Main Assembler ====================

export function assembleModularWeapon(
  blueprint: WeaponBlueprint,
  mats: CardboardMaterialLibrary
): AssembledWeapon {
  const root = new THREE.Group();
  const spinningParts: THREE.Object3D[] = [];
  const finishMats = createFinishMaterials(blueprint, mats);

  const recMeta = getReceiverMeta(blueprint.receiver);
  const barMeta = getBarrelMeta(blueprint.barrel);
  const muzMeta = getMuzzleMeta(blueprint.muzzle);

  // Build receiver
  const receiverGroup = buildReceiverGroup(blueprint.receiver, finishMats, mats);
  root.add(receiverGroup);

  // Compute exact socket anchors from receiver & barrel chain
  const barrelPos = new THREE.Vector3(...recMeta.sockets.barrel);
  const muzzlePos = barrelPos.clone().add(new THREE.Vector3(0, 0, -barMeta.length));
  const magazinePos = new THREE.Vector3(...recMeta.sockets.magazine);
  const sightPos = new THREE.Vector3(...recMeta.sockets.sight);
  const gripPos = new THREE.Vector3(...recMeta.sockets.grip);
  const railLeftPos = new THREE.Vector3(...recMeta.sockets.railLeft);
  const railRightPos = new THREE.Vector3(...recMeta.sockets.railRight);

  const sockets: Record<SnapSocketId, SocketAnchor> = {
    barrel: { id: 'barrel', basePosition: barrelPos, explodeDir: new THREE.Vector3(0, 0, -0.22) },
    muzzle: { id: 'muzzle', basePosition: muzzlePos, explodeDir: new THREE.Vector3(0, 0, -0.44) },
    magazine: { id: 'magazine', basePosition: magazinePos, explodeDir: new THREE.Vector3(0, -0.22, 0) },
    sight: { id: 'sight', basePosition: sightPos, explodeDir: new THREE.Vector3(0, 0.22, 0) },
    grip: { id: 'grip', basePosition: gripPos, explodeDir: new THREE.Vector3(0, -0.08, 0.24) },
    railLeft: { id: 'railLeft', basePosition: railLeftPos, explodeDir: new THREE.Vector3(-0.24, 0, 0) },
    railRight: { id: 'railRight', basePosition: railRightPos, explodeDir: new THREE.Vector3(0.24, 0, 0) },
  };

  const barrelGroup = buildBarrelGroup(blueprint.barrel, finishMats, mats, spinningParts);
  barrelGroup.position.copy(barrelPos);

  const muzzleGroup = buildMuzzleGroup(blueprint.muzzle, finishMats, mats);
  muzzleGroup.position.copy(muzzlePos);

  const magazineGroup = buildMagazineGroup(blueprint.magazine, finishMats, mats, spinningParts);
  magazineGroup.position.copy(magazinePos);

  const sightGroup = buildSightGroup(blueprint.sight, finishMats, mats);
  sightGroup.position.copy(sightPos);

  const gripGroup = buildGripGroup(blueprint.grip, finishMats, mats);
  gripGroup.position.copy(gripPos);

  const railLeftGroup = buildRailAccessoryGroup(blueprint.railLeft, -1, finishMats, mats);
  railLeftGroup.position.copy(railLeftPos);

  const railRightGroup = buildRailAccessoryGroup(blueprint.railRight, 1, finishMats, mats);
  railRightGroup.position.copy(railRightPos);

  // Muzzle point & muzzle flash positioned dynamically at the very tip of barrel + muzzle!
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, -muzMeta.extraLength - 0.03);
  const muzzleFlash = createMuzzleStar();
  muzzleFlash.position.copy(muzzlePoint.position);
  if (barMeta.pellets > 1) {
    muzzleFlash.scale.setScalar(1.4);
  } else if (muzMeta.silenced) {
    muzzleFlash.scale.setScalar(0.55);
  }
  muzzleGroup.add(muzzlePoint, muzzleFlash);

  root.add(
    barrelGroup,
    muzzleGroup,
    magazineGroup,
    sightGroup,
    gripGroup,
    railLeftGroup,
    railRightGroup
  );

  // Compute exact, obstruction-free ADS camera alignment for this specific receiver + barrel + muzzle + sight combo
  const receiverTopY =
    blueprint.receiver === 'tape_dispenser'
      ? 0.104
      : blueprint.receiver === 'heavy_parcel'
      ? 0.097
      : blueprint.receiver === 'origami_frame'
      ? 0.092
      : 0.086;

  const muzzleTopRadius =
    blueprint.muzzle === 'funnel_cone'
      ? 0.084
      : blueprint.muzzle === 'tp_silencer'
      ? 0.052
      : blueprint.muzzle === 'staple_spike'
      ? 0.048
      : blueprint.barrel === 'gatling_quad'
      ? 0.056
      : 0.045;
  const clearTopY = Math.max(receiverTopY, barrelPos.y + muzzleTopRadius);

  let aimY: number;
  let adsZ: number;
  if (blueprint.sight === 'tp_scope') {
    // Align camera axis dead-center through the hollow toilet-paper scope bore
    aimY = sightPos.y + 0.062;
    // Place rear eyepiece (sightPos.z + 0.06) at camera z = -0.125 for a crisp full-bore view
    adsZ = -0.125 - (sightPos.z + 0.06);
  } else if (blueprint.sight === 'cardboard_reflex') {
    // Align dead-center on the glowing red dot inside the wide cardboard reflex frame
    aimY = Math.max(sightPos.y + 0.05, clearTopY + 0.006);
    adsZ = -0.22 - sightPos.z;
  } else if (blueprint.sight === 'paperclip_iron') {
    // Center sightline right on the red front post tip inside the tall open paperclip arch
    aimY = Math.max(sightPos.y + 0.046, clearTopY + 0.006);
    adsZ = -0.23 - sightPos.z;
  } else if (blueprint.sight === 'marker_laser') {
    // Look cleanly OVER the solid marker pen & cap while its red laser beam leads into the target
    aimY = Math.max(sightPos.y + 0.064, clearTopY + 0.018);
    adsZ = -0.31 - sightPos.z;
  } else {
    // No sight: clear over-the-top alignment above receiver, barrel, and funnel muzzle
    aimY = clearTopY + 0.024;
    adsZ = -0.28;
  }

  const adsOffset = new THREE.Vector3(0, -aimY, adsZ);

  const dispose = () => {
    finishMats.owned.forEach((m) => m.dispose());
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  };

  return {
    root,
    muzzlePoint,
    muzzleFlash,
    adsOffset,
    sockets,
    partGroups: {
      receiver: receiverGroup,
      barrel: barrelGroup,
      muzzle: muzzleGroup,
      magazine: magazineGroup,
      sight: sightGroup,
      grip: gripGroup,
      railLeft: railLeftGroup,
      railRight: railRightGroup,
    },
    spinningParts,
    dispose,
  };
}

/**
 * Builds a translucent golden snap-preview mesh for drag-and-drop magnetic snapping on the 3D workbench.
 */
export function buildGhostSnapPreview(
  socket: SnapSocketId,
  partId: string,
  mats: CardboardMaterialLibrary
): THREE.Group {
  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0xeab308,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.52,
    roughness: 0.3,
    depthWrite: false,
  });

  const dummyFinish: FinishMatSet = {
    body: ghostMat,
    bodyDark: ghostMat,
    accent: ghostMat,
    owned: [],
  };

  let group: THREE.Group;
  if (socket === 'barrel') {
    group = buildBarrelGroup(partId as BarrelId, dummyFinish, mats, []);
  } else if (socket === 'muzzle') {
    group = buildMuzzleGroup(partId as MuzzleId, dummyFinish, mats);
  } else if (socket === 'magazine') {
    group = buildMagazineGroup(partId as MagazineId, dummyFinish, mats, []);
  } else if (socket === 'sight') {
    group = buildSightGroup(partId as SightId, dummyFinish, mats);
  } else if (socket === 'grip') {
    group = buildGripGroup(partId as GripId, dummyFinish, mats);
  } else if (socket === 'railLeft') {
    group = buildRailAccessoryGroup(partId as RailAccId, -1, dummyFinish, mats);
  } else {
    group = buildRailAccessoryGroup(partId as RailAccId, 1, dummyFinish, mats);
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      (obj as THREE.Mesh).material = ghostMat;
    }
  });
  group.userData.ghostMat = ghostMat;
  return group;
}
