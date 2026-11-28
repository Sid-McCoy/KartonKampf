import * as THREE from 'three';
import { CardboardMaterialLibrary } from './textures';
import {
  CardinalDir,
  ColliderBox,
  DestructibleCrate,
  EnemyArchetype,
  EnemyBehaviorRole,
  isFinaleArchetype,
  isStartArchetype,
  isSupplyArchetype,
  LevelEnemySpawn,
  LevelGate,
  LevelPickupSpawn,
  LevelRoomDef,
  LevelSize,
  ProceduralLevelResult,
  RoomArchetype,
} from './types';

export const CELL_SIZE = 20;

const DIR_DELTA: Record<CardinalDir, { dx: number; dz: number; yaw: number }> = {
  N: { dx: 0, dz: -1, yaw: 0 },
  S: { dx: 0, dz: 1, yaw: Math.PI },
  E: { dx: 1, dz: 0, yaw: -Math.PI / 2 },
  W: { dx: -1, dz: 0, yaw: Math.PI / 2 },
};

const OPPOSITE_DIR: Record<CardinalDir, CardinalDir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

const ALL_DIRS: CardinalDir[] = ['N', 'E', 'W', 'S'];

// ==================== Deterministic Seeded PRNG ====================

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  const clean = seed.trim().toUpperCase() || 'KARTON-1';
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let state = hashSeed(seed) || 1337;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomSeed(): string {
  const words = ['KARTON', 'BASTEL', 'ORIGAMI', 'KLEBE', 'TACKER', 'PAPPE', 'WERK'];
  const word = words[Math.floor(Math.random() * words.length)];
  const num = 100 + Math.floor(Math.random() * 899);
  return `${word}-${num}`;
}

// ==================== Logical Grid Graph Generator ====================

interface GridNode {
  id: number;
  gx: number;
  gz: number;
  archetype: RoomArchetype;
  name: string;
  isSideRoom: boolean;
  mainStepIndex: number; // 0 = start, 1..M = main combat rooms, -1 = side room
  connections: Set<CardinalDir>;
  nextMainDir?: CardinalDir;
  entryDir?: CardinalDir; // Direction from which the player typically enters
}

function keyOf(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

const ARCHETYPE_NAMES: Record<RoomArchetype, string[]> = {
  // 3 Start rooms
  start: ['Bastel-Schleuse'],
  start_desk: ['Schreib-Startpunkt'],
  start_drafting: ['Zeichenbrett-Einstieg'],
  // 12 Main combat rooms
  corridor: ['Verpackungs-Gang', 'Versand-Knick', 'Karton-Kurve', 'Paket-Flur'],
  warehouse: ['Klebeband-Lager', 'Versandhalle', 'Stapel-Depot', 'Kisten-Saal'],
  baffle: ['Origami-Schlucht', 'Faltwand-Labyrinth', 'Papp-Irrgarten'],
  pillars: ['Klebestift-Halle', 'Werkstatt-Hof', 'Säulen-Kammer'],
  book_aisles: ['Bücher-Gasse', 'Lexikon-Flur', 'Wälzer-Passage'],
  ruler_avenue: ['Lineal-Allee', 'Mess-Schneise', 'Zentimeter-Bahn'],
  eraser_chokepoint: ['Radier-Engpass', 'Gummi-Schleuse', 'Zweifarben-Tor'],
  sharpener_rotunda: ['Anspitzer-Rondell', 'Späne-Hof', 'Klingen-Kreisel'],
  notebook_trenches: ['Ringbuch-Feld', 'Heft-Gräben', 'Karo-Stellung'],
  pencil_forest: ['Bleistift-Hain', 'Graphit-Saal', 'Sechskant-Wald'],
  sticky_courtyard: ['Haftnotiz-Hof', 'Zettel-Platz', 'Merkblock-Forum'],
  clip_gallery: ['Klammer-Galerie', 'Bügel-Halle', 'Metallbogen-Gang'],
  // 3 Side supply rooms
  supply: ['Vorrats-Kammer', 'Bastel-Lager', 'Reserve-Box'],
  supply_bookshelf: ['Lexikon-Nische', 'Buch-Versteck', 'Lese-Kammer'],
  supply_pencilbox: ['Stifte-Depot', 'Federmäppchen-Kammer', 'Lineal-Nische'],
  // 3 Boss / Finale halls
  finale: ['Chef-Werkbank & Ziel'],
  finale_library: ['Chef-Bibliothek & Ziel'],
  finale_drafting: ['Meister-Schreibtisch & Ziel'],
};

const START_POOL: RoomArchetype[] = ['start', 'start_desk', 'start_drafting'];

const MAIN_COMBAT_POOL: RoomArchetype[] = [
  'corridor',
  'warehouse',
  'baffle',
  'pillars',
  'book_aisles',
  'ruler_avenue',
  'eraser_chokepoint',
  'sharpener_rotunda',
  'notebook_trenches',
  'pencil_forest',
  'sticky_courtyard',
  'clip_gallery',
];

const SUPPLY_POOL: RoomArchetype[] = ['supply', 'supply_bookshelf', 'supply_pencilbox'];

const FINALE_POOL: RoomArchetype[] = ['finale', 'finale_library', 'finale_drafting'];

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function generateLevelGraph(
  seed: string,
  size: LevelSize,
  rng: () => number
): { nodes: GridNode[]; mainCombatIds: number[] } {
  // Main combat sector count (excluding start room, including finale) — unchanged per run!
  const mainCombatCount = size === 'short' ? 4 : size === 'long' ? 7 : 5;
  const maxSideRooms = size === 'short' ? 2 : size === 'long' ? 4 : 3;

  const map = new Map<string, GridNode>();
  const nodes: GridNode[] = [];

  const addNode = (
    gx: number,
    gz: number,
    archetype: RoomArchetype,
    isSideRoom: boolean,
    mainStepIndex: number
  ): GridNode => {
    const names = ARCHETYPE_NAMES[archetype];
    const name = names[Math.floor(rng() * names.length)];
    const node: GridNode = {
      id: nodes.length,
      gx,
      gz,
      archetype,
      name,
      isSideRoom,
      mainStepIndex,
      connections: new Set<CardinalDir>(),
    };
    nodes.push(node);
    map.set(keyOf(gx, gz), node);
    return node;
  };

  // 1. Start Room at (0, 0) draws from 3 distinct Start Room variants and steps North into Sector 1
  const chosenStart = START_POOL[Math.floor(rng() * START_POOL.length)];
  const startNode = addNode(0, 0, chosenStart, false, 0);
  const mainChain: GridNode[] = [startNode];

  let curX = 0;
  let curZ = 0;
  let prevDir: CardinalDir = 'N';
  let consecutiveStraight = 0;

  // Deterministic Fisher-Yates bag of all 12 combat rooms -> zero repeats across every 4-7 sector run!
  const shuffledCombatPool = shuffleWithRng(MAIN_COMBAT_POOL, rng);
  const chosenFinale = FINALE_POOL[Math.floor(rng() * FINALE_POOL.length)];

  for (let step = 1; step <= mainCombatCount; step++) {
    let chosenDir: CardinalDir = 'N';

    if (step === 1) {
      chosenDir = 'N';
    } else {
      // Allowed directions: Forward (N), Left (W), Right (E) — never backtrack South so level feels forward-flowing & coherent!
      // Also enforce gentle horizontal bounds (|gx| <= 3) so rooms stay well-proportioned.
      const candidates: Array<{ dir: CardinalDir; weight: number }> = [];
      const dirsToTest: CardinalDir[] = ['N', 'E', 'W'];

      for (const dir of dirsToTest) {
        const nx = curX + DIR_DELTA[dir].dx;
        const nz = curZ + DIR_DELTA[dir].dz;
        if (Math.abs(nx) > 3) continue;
        if (map.has(keyOf(nx, nz))) continue;

        // Avoid touching 2+ existing cells prematurely so branches remain spacious
        let adjacentOccupied = 0;
        for (const checkD of ALL_DIRS) {
          if (map.has(keyOf(nx + DIR_DELTA[checkD].dx, nz + DIR_DELTA[checkD].dz))) {
            adjacentOccupied++;
          }
        }
        if (adjacentOccupied > 1) continue;

        let weight = 1.0;
        // Encourage authentic Left/Right turns after going straight!
        if (dir === prevDir) {
          weight = consecutiveStraight >= 1 ? 0.55 : 1.1;
        } else if (dir === 'E' || dir === 'W') {
          weight = consecutiveStraight >= 1 ? 2.1 : 1.35;
        } else if (dir === 'N') {
          weight = prevDir !== 'N' ? 1.75 : 1.0;
        }
        candidates.push({ dir, weight });
      }

      if (candidates.length === 0) {
        // Fallback: force North (always free since we never go South)
        chosenDir = 'N';
      } else {
        const totalW = candidates.reduce((s, c) => s + c.weight, 0);
        let roll = rng() * totalW;
        chosenDir = candidates[0].dir;
        for (const c of candidates) {
          roll -= c.weight;
          if (roll <= 0) {
            chosenDir = c.dir;
            break;
          }
        }
      }
    }

    const prevNode = mainChain[mainChain.length - 1];
    curX += DIR_DELTA[chosenDir].dx;
    curZ += DIR_DELTA[chosenDir].dz;

    const archetype: RoomArchetype =
      step === mainCombatCount
        ? chosenFinale
        : shuffledCombatPool[(step - 1) % shuffledCombatPool.length];

    const nextNode = addNode(curX, curZ, archetype, false, step);
    prevNode.connections.add(chosenDir);
    prevNode.nextMainDir = chosenDir;
    nextNode.connections.add(OPPOSITE_DIR[chosenDir]);
    nextNode.entryDir = OPPOSITE_DIR[chosenDir];

    if (chosenDir === prevDir) consecutiveStraight++;
    else consecutiveStraight = 0;
    prevDir = chosenDir;

    mainChain.push(nextNode);
  }

  // 2. Attach purposeful branching Side Supply Rooms drawn without repeat from 3 Supply variants!
  const eligibleHosts = mainChain.slice(1, mainChain.length - 1);
  const shuffledHosts = shuffleWithRng(eligibleHosts, rng);
  const shuffledSupplyPool = shuffleWithRng(SUPPLY_POOL, rng);
  let placedSideRooms = 0;

  for (const host of shuffledHosts) {
    if (placedSideRooms >= maxSideRooms) break;
    const freeDirs = ALL_DIRS.filter((d) => {
      if (host.connections.has(d)) return false;
      const nx = host.gx + DIR_DELTA[d].dx;
      const nz = host.gz + DIR_DELTA[d].dz;
      if (Math.abs(nx) > 4 || nz > 0) return false;
      return !map.has(keyOf(nx, nz));
    });
    if (freeDirs.length === 0) continue;

    // Prefer branching Left/Right (E/W) for memorable side detours!
    const sidePreferred = freeDirs.filter((d) => d === 'E' || d === 'W');
    const dir =
      sidePreferred.length > 0
        ? sidePreferred[Math.floor(rng() * sidePreferred.length)]
        : freeDirs[Math.floor(rng() * freeDirs.length)];

    const sx = host.gx + DIR_DELTA[dir].dx;
    const sz = host.gz + DIR_DELTA[dir].dz;
    const supplyArchetype = shuffledSupplyPool[placedSideRooms % shuffledSupplyPool.length];
    const sideNode = addNode(sx, sz, supplyArchetype, true, -1);
    host.connections.add(dir);
    sideNode.connections.add(OPPOSITE_DIR[dir]);
    sideNode.entryDir = OPPOSITE_DIR[dir];
    placedSideRooms++;
  }

  const mainCombatIds = mainChain.slice(1).map((n) => n.id);
  return { nodes, mainCombatIds };
}

// ==================== 3D Modular Cardboard Builder ====================

interface BoxCfg {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  variant: 'base' | 'stamped' | 'dark' | 'light';
  openFlaps?: boolean;
  tapeTop?: boolean;
  isWall?: boolean;
}

export function buildProceduralCardboardLevel(
  mats: CardboardMaterialLibrary,
  seed: string,
  size: LevelSize
): ProceduralLevelResult {
  const rng = createRng(seed);
  const { nodes, mainCombatIds } = generateLevelGraph(seed, size, rng);

  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const shootableMeshes: THREE.Object3D[] = [];
  const destructibleCrates: DestructibleCrate[] = [];
  let nextCrateId = 1;
  const gates: LevelGate[] = [];
  const rooms: LevelRoomDef[] = [];
  const enemySpawns: LevelEnemySpawn[] = [];
  const pickupSpawns: LevelPickupSpawn[] = [];
  const ownedMaterials: THREE.Material[] = [];

  const registerBoxCollider = (
    x: number,
    baseY: number,
    z: number,
    w: number,
    h: number,
    d: number,
    isWall = false
  ): ColliderBox => {
    const box: ColliderBox = {
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      isWall,
      enabled: true,
    };
    colliders.push(box);
    return box;
  };

  // Helper: Check if a candidate (x, z, r) collides with any existing floor-level collider
  const hitsExistingCollider = (x: number, z: number, radius: number): boolean => {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.minY > 1.2) continue;
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) {
        return true;
      }
    }
    return false;
  };

  const addWorkshopWall = (x: number, z: number, w: number, h: number, d: number) => {
    if (w < 0.08 || d < 0.08) return;
    const lowerH = Math.min(3.0, h);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, d), mats.workbenchWood);
    lower.position.set(x, lowerH / 2, z);
    lower.receiveShadow = true;
    group.add(lower);
    shootableMeshes.push(lower);

    if (h > lowerH) {
      const upperH = h - lowerH;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, d), mats.workshopWall);
      upper.position.set(x, lowerH + upperH / 2, z);
      upper.receiveShadow = true;
      group.add(upper);
      shootableMeshes.push(upper);
    }
    registerBoxCollider(x, 0, z, w, h, d, true);
  };

  const addWorkshopWindow = (x: number, y: number, z: number, rotY: number) => {
    const winGroup = new THREE.Group();
    winGroup.position.set(x, y, z);
    winGroup.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.1, 0.22), mats.workbenchWood);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.5), mats.windowGlow);
    pane.position.z = 0.13;
    const mv = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.6, 0.26), mats.workbenchWood);
    const mh = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.14, 0.26), mats.workbenchWood);
    winGroup.add(frame, pane, mv, mh);
    group.add(winGroup);
  };

  // Yellow packing-tape floor chevron oriented along any CardinalDir (N/S/E/W)
  const addFloorChevron = (x: number, z: number, dir: CardinalDir) => {
    const chev = new THREE.Group();
    chev.position.set(x, 0.018, z);
    chev.rotation.y = DIR_DELTA[dir].yaw;
    const armGeo = new THREE.BoxGeometry(0.88, 0.014, 0.22);
    const leftArm = new THREE.Mesh(armGeo, mats.packingTapeYellow);
    leftArm.position.set(-0.31, 0, 0.2);
    leftArm.rotation.y = 0.68;
    const rightArm = new THREE.Mesh(armGeo, mats.packingTapeYellow);
    rightArm.position.set(0.31, 0, 0.2);
    rightArm.rotation.y = -0.68;
    chev.add(leftArm, rightArm);
    group.add(chev);
  };

  // Helper: Procedural marker-ink tear/crease overlays on all 4 vertical crate sides
  const buildCrateDamageOverlay = (
    w: number,
    h: number,
    d: number,
    heavy: boolean
  ): THREE.Group => {
    const overlay = new THREE.Group();
    const stripMat = heavy ? mats.markerBlack : mats.cardboardDark;
    const lenH = Math.min(w * (heavy ? 0.72 : 0.48), 2.1);
    const lenD = Math.min(d * (heavy ? 0.72 : 0.48), 2.1);
    const thick = heavy ? 0.095 : 0.055;
    const depthOffset = 0.014;
    const yMid = h * (heavy ? 0.44 : 0.56);

    const addCrackOnZ = (zPos: number, angle: number, yShift: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(lenH, thick, 0.022), stripMat);
      m.position.set(0, yMid + yShift, zPos);
      m.rotation.z = angle;
      overlay.add(m);
    };
    const addCrackOnX = (xPos: number, angle: number, yShift: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.022, thick, lenD), stripMat);
      m.position.set(xPos, yMid + yShift, 0);
      m.rotation.x = angle;
      overlay.add(m);
    };

    const tilt = heavy ? -0.52 : 0.34;
    addCrackOnZ(d / 2 + depthOffset, tilt, 0);
    addCrackOnZ(-d / 2 - depthOffset, -tilt, 0);
    addCrackOnX(w / 2 + depthOffset, tilt, 0);
    addCrackOnX(-w / 2 - depthOffset, -tilt, 0);

    if (heavy) {
      // Secondary cross-tear + exposed dark cardboard tear band near top rim
      addCrackOnZ(d / 2 + depthOffset + 0.004, 0.42, h * 0.14);
      addCrackOnZ(-d / 2 - depthOffset - 0.004, -0.42, -h * 0.12);
      addCrackOnX(w / 2 + depthOffset + 0.004, -0.38, -h * 0.1);
      addCrackOnX(-w / 2 - depthOffset - 0.004, 0.38, h * 0.12);
    }

    overlay.visible = false;
    return overlay;
  };

  // Hinged 4-flap cardboard shipping crate (bottom-center pivot for hit shake & destructible cover!)
  const addCardboardBox = (cfg: BoxCfg) => {
    const boxGroup = new THREE.Group();
    boxGroup.position.set(cfg.x, cfg.y, cfg.z);

    const baseMat =
      cfg.variant === 'stamped'
        ? mats.cardboardStamped
        : cfg.variant === 'dark'
        ? mats.cardboardDark
        : cfg.variant === 'light'
        ? mats.cardboardLight
        : mats.cardboardBase;

    const isDestructible = !cfg.isWall;
    const mat = isDestructible ? baseMat.clone() : baseMat;
    if (isDestructible) {
      ownedMaterials.push(mat);
    }

    const body = new THREE.Mesh(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d), mat);
    body.position.set(0, cfg.h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    boxGroup.add(body);
    shootableMeshes.push(body);

    if (!cfg.openFlaps && cfg.tapeTop !== false) {
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.w + 0.03, 0.03, Math.min(0.26, cfg.d * 0.25)),
        cfg.variant === 'stamped' ? mats.packingTapeYellow : mats.packingTapeTan
      );
      tape.position.set(0, cfg.h + 0.016, 0);
      tape.receiveShadow = true;
      boxGroup.add(tape);
    }

    if (cfg.openFlaps) {
      const topY = cfg.h;
      const rimInset = 0.08;
      if (cfg.w > rimInset * 3 && cfg.d > rimInset * 3) {
        const innerShadow = new THREE.Mesh(
          new THREE.PlaneGeometry(cfg.w - rimInset * 2, cfg.d - rimInset * 2),
          mats.cardboardDark
        );
        innerShadow.rotation.x = -Math.PI / 2;
        innerShadow.position.set(0, topY + 0.006, 0);
        innerShadow.receiveShadow = true;
        boxGroup.add(innerShadow);
      }

      const flapThick = 0.055;
      const hingeInset = 0.022;
      const flapLenZ = Math.min(cfg.d * 0.45, 0.85);
      const flapLenX = Math.min(cfg.w * 0.4, 0.74);
      const flapMats: THREE.Material[] = [
        mats.cardboardFlutedEdge,
        mats.cardboardFlutedEdge,
        mats.cardboardLight,
        mat,
        mats.cardboardFlutedEdge,
        mats.cardboardFlutedEdge,
      ];

      const fSeed = Math.abs(Math.sin(cfg.x * 12.9898 + cfg.z * 78.233));
      const frontAngle = 0.34 + fSeed * 0.3;
      const backAngle = 0.4 + ((fSeed * 1.73) % 1) * 0.32;
      const leftAngle = 0.24 + ((fSeed * 2.41) % 1) * 0.38;
      const rightAngle = -0.12 + ((fSeed * 3.17) % 1) * 0.56;

      const fbGeo = new THREE.BoxGeometry(Math.max(0.2, cfg.w - 0.06), flapThick, flapLenZ);
      const lrGeo = new THREE.BoxGeometry(flapLenX, flapThick, Math.max(0.2, cfg.d - 0.06));

      const frontHinge = new THREE.Group();
      frontHinge.position.set(0, topY - flapThick * 0.5, cfg.d / 2 - hingeInset);
      frontHinge.rotation.x = -frontAngle;
      const frontFlap = new THREE.Mesh(fbGeo, flapMats);
      frontFlap.position.set(0, 0, flapLenZ / 2);
      frontFlap.castShadow = true;
      frontFlap.receiveShadow = true;
      frontHinge.add(frontFlap);

      const tornTape = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.18, cfg.w * 0.7), 0.012, 0.14),
        cfg.variant === 'stamped' ? mats.packingTapeYellow : mats.packingTapeTan
      );
      tornTape.position.set(0, -flapThick * 0.5 - 0.006, flapLenZ - 0.08);
      frontHinge.add(tornTape);

      const backHinge = new THREE.Group();
      backHinge.position.set(0, topY - flapThick * 0.5, -cfg.d / 2 + hingeInset);
      backHinge.rotation.x = backAngle;
      const backFlap = new THREE.Mesh(fbGeo, flapMats);
      backFlap.position.set(0, 0, -flapLenZ / 2);
      backFlap.castShadow = true;
      backFlap.receiveShadow = true;
      backHinge.add(backFlap);

      const leftHinge = new THREE.Group();
      leftHinge.position.set(-cfg.w / 2 + hingeInset, topY - flapThick * 0.5, 0);
      leftHinge.rotation.z = -leftAngle;
      const leftFlap = new THREE.Mesh(lrGeo, flapMats);
      leftFlap.position.set(-flapLenX / 2, 0, 0);
      leftFlap.castShadow = true;
      leftFlap.receiveShadow = true;
      leftHinge.add(leftFlap);

      const rightHinge = new THREE.Group();
      rightHinge.position.set(cfg.w / 2 - hingeInset, topY - flapThick * 0.5, 0);
      rightHinge.rotation.z = rightAngle;
      const rightFlap = new THREE.Mesh(lrGeo, flapMats);
      rightFlap.position.set(flapLenX / 2, 0, 0);
      rightFlap.castShadow = true;
      rightFlap.receiveShadow = true;
      rightHinge.add(rightFlap);

      boxGroup.add(frontHinge, backHinge, leftHinge, rightHinge);
    }

    const collider = registerBoxCollider(
      cfg.x,
      cfg.y,
      cfg.z,
      cfg.w,
      cfg.h,
      cfg.d,
      cfg.isWall ?? false
    );

    if (isDestructible) {
      const crateId = nextCrateId++;
      body.userData.destructibleCrateId = crateId;
      body.userData.isDestroyedCover = false;

      const crackStage1 = buildCrateDamageOverlay(cfg.w, cfg.h, cfg.d, false);
      const crackStage2 = buildCrateDamageOverlay(cfg.w, cfg.h, cfg.d, true);
      boxGroup.add(crackStage1, crackStage2);

      const volume = cfg.w * cfg.h * cfg.d;
      const baseHp = Math.round(THREE.MathUtils.clamp(105 + volume * 11.5, 115, 250));

      destructibleCrates.push({
        id: crateId,
        group: boxGroup,
        bodyMesh: body,
        collider,
        center: new THREE.Vector3(cfg.x, cfg.y + cfg.h / 2, cfg.z),
        size: new THREE.Vector3(cfg.w, cfg.h, cfg.d),
        basePos: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
        baseHp,
        hp: baseHp,
        maxHp: baseHp,
        destroyed: false,
        shakeTimer: 0,
        damageStage: 0,
        bodyMat: mat,
        crackStage1,
        crackStage2,
      });
    }

    group.add(boxGroup);
  };

  const addGiantTapeRoll = (
    x: number,
    z: number,
    colorMat: THREE.MeshStandardMaterial,
    radius = 1.12
  ) => {
    const roll = new THREE.Group();
    roll.position.set(x, 0, z);
    const height = 1.16;

    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, height, 20, 1, true),
      colorMat
    );
    outer.position.y = height / 2;
    outer.castShadow = true;
    outer.receiveShadow = true;

    const innerR = radius * 0.62;
    const topRing = new THREE.Mesh(new THREE.RingGeometry(innerR, radius, 20), mats.cardboardLight);
    topRing.rotation.x = -Math.PI / 2;
    topRing.position.y = height;
    topRing.receiveShadow = true;

    const innerMat = mats.cardboardFlutedEdge.clone();
    innerMat.side = THREE.DoubleSide;
    ownedMaterials.push(innerMat);
    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR, innerR, height + 0.01, 16, 1, true),
      innerMat
    );
    inner.position.y = height / 2;

    roll.add(outer, topRing, inner);
    group.add(roll);
    shootableMeshes.push(outer);
    registerBoxCollider(x, 0, z, radius * 1.82, height, radius * 1.82);
  };

  const addGlueStickTower = (x: number, z: number) => {
    const tower = new THREE.Group();
    tower.position.set(x, 0, z);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.92, 3.8, 16),
      mats.packingTapeYellow
    );
    body.position.y = 1.9;
    body.castShadow = true;
    body.receiveShadow = true;

    const baseDial = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.62, 16), mats.markerRed);
    baseDial.position.y = 0.31;

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.9, 16), mats.markerBlack);
    cap.position.y = 4.25;

    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.94, 1.5, 16), mats.paperWhite);
    label.position.y = 2.1;

    tower.add(body, baseDial, cap, label);
    group.add(tower);
    shootableMeshes.push(body);
    registerBoxCollider(x, 0, z, 1.84, 4.8, 1.84);
  };

  // ==================== Composite 3D Desk-Giant Prop Builders ====================

  const bookCovers = [
    mats.bookCoverNavy,
    mats.bookCoverBurgundy,
    mats.bookCoverForest,
    mats.bookCoverOchre,
  ];

  // Stacked hardcover books with cloth boards, ribbed spine, cream page blocks & ribbon bookmark
  const addGiantBookStack = (
    x: number,
    z: number,
    w: number,
    d: number,
    layers: number,
    colorOffset = 0,
    baseYaw = 0
  ) => {
    const stack = new THREE.Group();
    stack.position.set(x, 0, z);

    const layerH = 0.56;
    const boardT = 0.055;
    let curY = 0;

    for (let i = 0; i < layers; i++) {
      const book = new THREE.Group();
      const shrink = 1 - i * 0.045;
      const bw = w * shrink;
      const bd = d * shrink;
      const bh = layerH;
      const coverMat = bookCovers[(colorOffset + i) % bookCovers.length];

      book.position.y = curY;
      book.rotation.y = baseYaw + ((i % 2 === 0 ? 1 : -1) * 0.055 * (i > 0 ? 1 : 0));

      // Bottom & top hardcover boards
      const botBoard = new THREE.Mesh(new THREE.BoxGeometry(bw, boardT, bd), coverMat);
      botBoard.position.y = boardT / 2;
      botBoard.castShadow = true;
      botBoard.receiveShadow = true;

      const topBoard = new THREE.Mesh(new THREE.BoxGeometry(bw, boardT, bd), coverMat);
      topBoard.position.y = bh - boardT / 2;
      topBoard.castShadow = true;
      topBoard.receiveShadow = true;

      // Slightly recessed cream page block
      const pagesH = bh - boardT * 2;
      const pages = new THREE.Mesh(
        new THREE.BoxGeometry(bw - 0.14, pagesH, bd - 0.14),
        mats.bookPages
      );
      pages.position.set(0.03, bh / 2, 0);
      pages.castShadow = true;
      pages.receiveShadow = true;

      // Spine bar + two raised gold/cream spine ribs placed along the longer edge so AABB matches visuals
      if (bd >= bw) {
        const spine = new THREE.Mesh(new THREE.BoxGeometry(0.11, bh, bd), coverMat);
        spine.position.set(-bw / 2 + 0.055, bh / 2, 0);
        spine.castShadow = true;
        spine.receiveShadow = true;

        const ribGeo = new THREE.BoxGeometry(0.13, 0.045, bd * 0.88);
        const ribTop = new THREE.Mesh(ribGeo, mats.brassScrew);
        ribTop.position.set(-bw / 2 + 0.055, bh * 0.72, 0);
        const ribBot = new THREE.Mesh(ribGeo, mats.brassScrew);
        ribBot.position.set(-bw / 2 + 0.055, bh * 0.28, 0);
        book.add(botBoard, topBoard, pages, spine, ribTop, ribBot);
        shootableMeshes.push(pages, topBoard, spine);
      } else {
        const spine = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.11), coverMat);
        spine.position.set(0, bh / 2, -bd / 2 + 0.055);
        spine.castShadow = true;
        spine.receiveShadow = true;

        const ribGeo = new THREE.BoxGeometry(bw * 0.88, 0.045, 0.13);
        const ribTop = new THREE.Mesh(ribGeo, mats.brassScrew);
        ribTop.position.set(0, bh * 0.72, -bd / 2 + 0.055);
        const ribBot = new THREE.Mesh(ribGeo, mats.brassScrew);
        ribBot.position.set(0, bh * 0.28, -bd / 2 + 0.055);
        book.add(botBoard, topBoard, pages, spine, ribTop, ribBot);
        shootableMeshes.push(pages, topBoard, spine);
      }

      // Bookmark ribbon peeking out on the top book
      if (i === layers - 1) {
        const ribbon = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.42, 0.035),
          i % 2 === 0 ? mats.markerRed : mats.packingTapeYellow
        );
        ribbon.position.set(bw * 0.26, bh * 0.48, bd / 2 + 0.02);
        ribbon.rotation.z = 0.09;
        book.add(ribbon);
      }

      stack.add(book);
      curY += bh;
    }

    group.add(stack);
    registerBoxCollider(x, 0, z, w * 0.96, curY, d * 0.96, false);
  };

  // Standing wooden school ruler barrier propped upright with cardboard wedges (AI cover-safe thickness)
  const addGiantRulerBarrier = (
    x: number,
    z: number,
    length: number,
    height: number,
    axis: 'x' | 'z'
  ) => {
    const ruler = new THREE.Group();
    ruler.position.set(x, 0, z);
    if (axis === 'z') {
      ruler.rotation.y = Math.PI / 2;
    }

    const slabT = 0.22;
    const faceMats: THREE.Material[] = [
      mats.workbenchWood,
      mats.workbenchWood,
      mats.workbenchWood,
      mats.workbenchWood,
      mats.rulerWood,
      mats.rulerWood,
    ];
    const body = new THREE.Mesh(new THREE.BoxGeometry(length, height, slabT), faceMats);
    body.position.y = height / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    // Dark brass/bevel measurement rim along top edge
    const topStrip = new THREE.Mesh(
      new THREE.BoxGeometry(length + 0.02, 0.075, slabT + 0.03),
      mats.brassScrew
    );
    topStrip.position.y = height - 0.038;

    // Twin cardboard prop feet keeping the ruler upright on the cutting mat
    const footOffsets = [-length * 0.34, length * 0.34];
    for (const fx of footOffsets) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.72), mats.cardboardDark);
      foot.position.set(fx, 0.24, 0);
      foot.castShadow = true;
      foot.receiveShadow = true;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.76), mats.packingTapeTan);
      brace.position.set(fx, 0.48, 0);
      ruler.add(foot, brace);
      shootableMeshes.push(foot);
    }

    ruler.add(body, topStrip);
    group.add(ruler);
    shootableMeshes.push(body);

    const colW = axis === 'x' ? length : 0.72;
    const colD = axis === 'x' ? 0.72 : length;
    registerBoxCollider(x, 0, z, colW, height, colD, false);
  };

  // Classic two-tone pink/blue rubber school eraser wrapped in a paper sleeve
  const addGiantEraser = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    axis: 'x' | 'z'
  ) => {
    const eraser = new THREE.Group();
    eraser.position.set(x, 0, z);
    if (axis === 'z') {
      eraser.rotation.y = Math.PI / 2;
    }

    const span = axis === 'x' ? w : d;
    const thick = axis === 'x' ? d : w;
    const pinkLen = span * 0.62;
    const blueLen = span * 0.38;

    const pinkPart = new THREE.Mesh(new THREE.BoxGeometry(pinkLen, h, thick), mats.eraserPink);
    pinkPart.position.set(-span / 2 + pinkLen / 2, h / 2, 0);
    pinkPart.castShadow = true;
    pinkPart.receiveShadow = true;

    const bluePart = new THREE.Mesh(new THREE.BoxGeometry(blueLen, h, thick), mats.eraserBlue);
    bluePart.position.set(span / 2 - blueLen / 2, h / 2, 0);
    bluePart.castShadow = true;
    bluePart.receiveShadow = true;

    // Protective paper collar sleeve around the middle seam
    const sleeveLen = span * 0.36;
    const sleeve = new THREE.Mesh(
      new THREE.BoxGeometry(sleeveLen, h + 0.04, thick + 0.05),
      mats.paperWhite
    );
    sleeve.position.set(-span * 0.04, h / 2 + 0.01, 0);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(sleeveLen * 0.74, 0.18, thick + 0.075),
      mats.markerRed
    );
    stripe.position.set(-span * 0.04, h * 0.56, 0);

    const inkBar = new THREE.Mesh(
      new THREE.BoxGeometry(sleeveLen * 0.58, 0.07, thick + 0.08),
      mats.markerBlack
    );
    inkBar.position.set(-span * 0.04, h * 0.34, 0);

    eraser.add(pinkPart, bluePart, sleeve, stripe, inkBar);
    group.add(eraser);
    shootableMeshes.push(pinkPart, bluePart, sleeve);
    registerBoxCollider(x, 0, z, w, h, d, false);
  };

  // Upright hexagonal yellow pencil pillar (slender peek cover ideal for Q/E cover leaning!)
  const addGiantPencilColumn = (x: number, z: number, height = 3.7, tipUp = true) => {
    const pencil = new THREE.Group();
    pencil.position.set(x, 0, z);

    const r = 0.46;
    const eraserH = 0.36;
    const ferruleH = 0.32;
    const coneH = 0.78;
    const bodyH = Math.max(1.4, height - eraserH - ferruleH - coneH);

    if (tipUp) {
      // Base eraser + silver ferrule at bottom, sharpened graphite tip pointing skyward
      const baseEraser = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.94, r * 0.94, eraserH, 12),
        mats.eraserPink
      );
      baseEraser.position.y = eraserH / 2;

      const ferrule = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.02, r * 1.02, ferruleH, 12),
        mats.metalClip
      );
      ferrule.position.y = eraserH + ferruleH / 2;

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, bodyH, 6),
        mats.pencilYellow
      );
      shaft.position.y = eraserH + ferruleH + bodyH / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const woodCone = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.96, coneH, 6),
        mats.pencilWood
      );
      woodCone.position.y = eraserH + ferruleH + bodyH + coneH / 2;
      woodCone.castShadow = true;

      const leadTip = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.34, coneH * 0.36, 6),
        mats.markerBlack
      );
      leadTip.position.y = eraserH + ferruleH + bodyH + coneH - coneH * 0.17;

      pencil.add(baseEraser, ferrule, shaft, woodCone, leadTip);
      shootableMeshes.push(shaft, ferrule);
    } else {
      // Flat hexagonal shaft grounded directly, silver ferrule + pink eraser cap on top
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, bodyH + coneH * 0.5, 6),
        mats.pencilYellow
      );
      const sH = bodyH + coneH * 0.5;
      shaft.position.y = sH / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const ferrule = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.03, r * 1.03, ferruleH, 12),
        mats.metalClip
      );
      ferrule.position.y = sH + ferruleH / 2;

      const topEraser = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.94, r * 0.94, eraserH, 12),
        mats.eraserPink
      );
      topEraser.position.y = sH + ferruleH + eraserH / 2;
      topEraser.castShadow = true;

      pencil.add(shaft, ferrule, topEraser);
      shootableMeshes.push(shaft, ferrule);
    }

    group.add(pencil);
    registerBoxCollider(x, 0, z, 0.96, height, 0.96, false);
  };

  // Giant brushed-metal desktop pencil sharpener centerpiece with steel blade & brass screw
  const addGiantSharpener = (x: number, z: number, rotY = 0, scale = 1.0) => {
    const sh = new THREE.Group();
    sh.position.set(x, 0, z);
    sh.rotation.y = rotY;
    sh.scale.setScalar(scale);

    const w = 2.45;
    const h = 1.56;
    const d = 1.95;

    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.sharpenerMetal);
    mainBody.position.y = h / 2;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;

    // Sloped metallic top hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.28, d * 0.88), mats.sharpenerMetal);
    hood.position.set(0, h + 0.08, -0.05);
    hood.rotation.x = 0.14;
    hood.castShadow = true;

    // Recessed dark conical pencil entry bore on front face
    const boreRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.12, 16),
      mats.binderBlack
    );
    boreRim.rotation.x = Math.PI / 2;
    boreRim.position.set(0, h * 0.56, d / 2 + 0.02);

    const boreHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.15, 14),
      mats.markerBlack
    );
    boreHole.rotation.x = Math.PI / 2;
    boreHole.position.set(0, h * 0.56, d / 2 + 0.03);

    // Steel razor blade + brass screw on top
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.58), mats.metalClip);
    blade.position.set(0, h + 0.23, -0.08);
    blade.rotation.x = 0.14;
    blade.rotation.y = 0.12;

    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.09, 12),
      mats.brassScrew
    );
    screw.position.set(0.36, h + 0.27, -0.08);

    // Side grip ridges
    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.72, d * 0.74), mats.binderBlack);
      grip.position.set(side * (w / 2 + 0.03), h * 0.5, 0);
      sh.add(grip);
    }

    // Two subtle pencil-wood shavings resting on the floor beside the sharpener
    const shaving1 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.12, 0.08, 8), mats.pencilWood);
    shaving1.position.set(w * 0.62, 0.04, 0.52);
    shaving1.rotation.y = 0.6;
    const shaving2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.1, 0.07, 8), mats.pencilYellow);
    shaving2.position.set(-w * 0.58, 0.035, -0.46);

    sh.add(mainBody, hood, boreRim, boreHole, blade, screw, shaving1, shaving2);
    group.add(sh);
    shootableMeshes.push(mainBody, hood);

    const rotQuarter = Math.abs(Math.sin(rotY)) > 0.7;
    const colW = (rotQuarter ? d : w) * scale;
    const colD = (rotQuarter ? w : d) * scale;
    registerBoxCollider(x, 0, z, colW, (h + 0.24) * scale, colD, false);
  };

  // Giant stacked yellow sticky-note pad monolith with fanned top sheets
  const addGiantStickyNoteBlock = (x: number, z: number, size: number, height: number) => {
    const pad = new THREE.Group();
    pad.position.set(x, 0, z);

    const blockMats: THREE.Material[] = [
      mats.stickyNoteSide,
      mats.stickyNoteSide,
      mats.stickyNoteTop,
      mats.stickyNoteSide,
      mats.stickyNoteSide,
      mats.stickyNoteSide,
    ];
    const body = new THREE.Mesh(new THREE.BoxGeometry(size, height, size), blockMats);
    body.position.y = height / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    // Subtle cardboard pad backing base
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(size + 0.08, 0.1, size + 0.08),
      mats.cardboardDark
    );
    base.position.y = 0.05;

    // Slightly peeled & rotated top sticky note sheet for handcrafted depth
    const looseSheet = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.96, 0.04, size * 0.96),
      mats.stickyNoteTop
    );
    looseSheet.position.set(0.08, height + 0.05, 0.06);
    looseSheet.rotation.y = 0.09;
    looseSheet.rotation.x = -0.04;
    looseSheet.castShadow = true;

    pad.add(base, body, looseSheet);
    group.add(pad);
    shootableMeshes.push(body);
    registerBoxCollider(x, 0, z, size, height + 0.06, size, false);
  };

  // Upright spiral-bound ruled notebook divider (trench cover with metal spiral wire rings)
  const addNotebookDivider = (
    x: number,
    z: number,
    length: number,
    height: number,
    axis: 'x' | 'z'
  ) => {
    const nb = new THREE.Group();
    nb.position.set(x, 0, z);
    if (axis === 'z') {
      nb.rotation.y = Math.PI / 2;
    }

    const slabT = 0.28;
    const coverMats: THREE.Material[] = [
      mats.cardboardDark,
      mats.cardboardDark,
      mats.cardboardDark,
      mats.cardboardDark,
      mats.notebookRuled,
      mats.notebookRuled,
    ];
    const board = new THREE.Mesh(new THREE.BoxGeometry(length, height, slabT), coverMats);
    board.position.y = height / 2;
    board.castShadow = true;
    board.receiveShadow = true;

    // Metallic spiral wire rings across the top edge
    const ringCount = Math.max(4, Math.floor(length / 0.52));
    const ringGeo = new THREE.TorusGeometry(0.16, 0.032, 6, 12);
    for (let i = 0; i < ringCount; i++) {
      const rx = -length * 0.44 + (length * 0.88 * i) / Math.max(1, ringCount - 1);
      const ring = new THREE.Mesh(ringGeo, mats.metalClip);
      ring.position.set(rx, height + 0.03, 0);
      ring.rotation.y = Math.PI / 2;
      nb.add(ring);
    }

    // Cardboard stabilizer feet so the notebook trench stands firmly
    for (const fx of [-length * 0.34, length * 0.34]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.72), mats.cardboardDark);
      foot.position.set(fx, 0.22, 0);
      foot.castShadow = true;
      foot.receiveShadow = true;
      nb.add(foot);
      shootableMeshes.push(foot);
    }

    nb.add(board);
    group.add(nb);
    shootableMeshes.push(board);

    const colW = axis === 'x' ? length : 0.72;
    const colD = axis === 'x' ? 0.72 : length;
    registerBoxCollider(x, 0, z, colW, height, colD, false);
  };

  // Monumental Foldback binder-clip arch: two matte-black steel clip feet + high silver wire arch overhead
  const addBinderClipArch = (x: number, z: number, span: number, axis: 'x' | 'z') => {
    const arch = new THREE.Group();
    arch.position.set(x, 0, z);
    if (axis === 'z') {
      arch.rotation.y = Math.PI / 2;
    }

    const halfSpan = span / 2;
    const footW = 0.86;
    const footH = 1.72;
    const footD = 0.96;

    // Two grounded Foldback steel clamp pillars flanking a wide pass-through lane
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(footW, footH, footD),
        mats.binderBlack
      );
      pillar.position.set(side * halfSpan, footH / 2, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const lip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, footD + 0.08, 10),
        mats.metalClip
      );
      lip.rotation.x = Math.PI / 2;
      lip.position.set(side * halfSpan, footH, 0);

      // Rising silver wire struts curving cleanly above head height
      const riser = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 2.05, 8),
        mats.metalClip
      );
      riser.position.set(side * (halfSpan - 0.14), footH + 1.0, 0);
      riser.rotation.z = side * 0.14;

      arch.add(pillar, lip, riser);
      shootableMeshes.push(pillar);
    }

    // Overhead gleaming wire handle crossbar (high above y = 3.7m, completely clear to walk under)
    const crossbar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, span - 0.5, 10),
      mats.metalClip
    );
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, footH + 1.98, 0);
    arch.add(crossbar);

    group.add(arch);

    // Register two compact foot colliders so the central passage stays 100% open!
    if (axis === 'x') {
      registerBoxCollider(x - halfSpan, 0, z, footW, footH, footD, false);
      registerBoxCollider(x + halfSpan, 0, z, footW, footH, footD, false);
    } else {
      registerBoxCollider(x, 0, z - halfSpan, footD, footH, footW, false);
      registerBoxCollider(x, 0, z + halfSpan, footD, footH, footW, false);
    }
  };

  // Shared 20×20m floor tile & workbench under-slab geometry
  const floorTileGeo = new THREE.PlaneGeometry(CELL_SIZE + 0.2, CELL_SIZE + 0.2);
  const benchSlabGeo = new THREE.BoxGeometry(CELL_SIZE + 0.6, 0.4, CELL_SIZE + 0.6);

  const DOOR_W = 4.8;
  const DOOR_H = 4.2;
  const WALL_T = 0.72;
  const HALF_CELL = CELL_SIZE / 2;

  let minWorldX = Infinity;
  let maxWorldX = -Infinity;
  let minWorldZ = Infinity;
  let maxWorldZ = -Infinity;

  let goalPosition = new THREE.Vector3(0, 0, -20);
  let goalRingMesh!: THREE.Mesh;
  let goalPadMat!: THREE.MeshBasicMaterial;

  // Build every GridNode into a watertight, connected 3D workshop room
  for (const node of nodes) {
    const cx = node.gx * CELL_SIZE;
    const cz = node.gz * CELL_SIZE;

    // Room interior dimensions based on archetype (always <= 17.6m inside 20m cell for crisp doorways)
    let rw = 15.8;
    let rd = 15.8;
    let roomH = 8.8;

    if (isStartArchetype(node.archetype)) {
      rw = node.archetype === 'start' ? 11.4 : 12.0;
      rd = node.archetype === 'start' ? 11.4 : 12.0;
      roomH = 7.6;
    } else if (node.archetype === 'corridor') {
      const hasEW = node.connections.has('E') || node.connections.has('W');
      const hasNS = node.connections.has('N') || node.connections.has('S');
      rw = hasEW ? 14.8 : 10.6;
      rd = hasNS ? 14.8 : 10.6;
      roomH = 7.8;
    } else if (node.archetype === 'warehouse') {
      rw = 17.0;
      rd = 17.0;
      roomH = 9.4;
    } else if (node.archetype === 'baffle') {
      rw = 15.2;
      rd = 15.2;
      roomH = 8.4;
    } else if (node.archetype === 'pillars') {
      rw = 16.4;
      rd = 16.4;
      roomH = 9.2;
    } else if (node.archetype === 'book_aisles') {
      rw = 16.8;
      rd = 16.8;
      roomH = 9.4;
    } else if (node.archetype === 'ruler_avenue') {
      rw = 16.6;
      rd = 16.6;
      roomH = 8.8;
    } else if (node.archetype === 'eraser_chokepoint') {
      rw = 15.6;
      rd = 15.6;
      roomH = 8.4;
    } else if (node.archetype === 'sharpener_rotunda') {
      rw = 16.8;
      rd = 16.8;
      roomH = 9.2;
    } else if (node.archetype === 'notebook_trenches') {
      rw = 16.2;
      rd = 16.2;
      roomH = 8.6;
    } else if (node.archetype === 'pencil_forest') {
      rw = 16.6;
      rd = 16.6;
      roomH = 9.4;
    } else if (node.archetype === 'sticky_courtyard') {
      rw = 16.4;
      rd = 16.4;
      roomH = 8.8;
    } else if (node.archetype === 'clip_gallery') {
      rw = 16.4;
      rd = 16.4;
      roomH = 9.2;
    } else if (isSupplyArchetype(node.archetype)) {
      rw = node.archetype === 'supply' ? 11.2 : 11.8;
      rd = node.archetype === 'supply' ? 11.2 : 11.8;
      roomH = 7.8;
    } else if (isFinaleArchetype(node.archetype)) {
      rw = 17.6;
      rd = 17.6;
      roomH = 10.2;
    }

    const halfW = rw / 2;
    const halfD = rd / 2;

    minWorldX = Math.min(minWorldX, cx - HALF_CELL);
    maxWorldX = Math.max(maxWorldX, cx + HALF_CELL);
    minWorldZ = Math.min(minWorldZ, cz - HALF_CELL);
    maxWorldZ = Math.max(maxWorldZ, cz + HALF_CELL);

    rooms.push({
      id: node.id,
      gx: node.gx,
      gz: node.gz,
      centerX: cx,
      centerZ: cz,
      width: rw,
      depth: rd,
      minX: cx - halfW,
      maxX: cx + halfW,
      minZ: cz - halfD,
      maxZ: cz + halfD,
      archetype: node.archetype,
      name: node.name,
      isSideRoom: node.isSideRoom,
      mainStepIndex: node.mainStepIndex,
      connections: Array.from(node.connections),
      nextMainDir: node.nextMainDir,
    });

    // 1. Cell Cutting-Mat Floor & Wooden Workbench Sub-floor
    const floor = new THREE.Mesh(floorTileGeo, mats.cuttingMatFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    group.add(floor);
    shootableMeshes.push(floor);

    const slab = new THREE.Mesh(benchSlabGeo, mats.workbenchWood);
    slab.position.set(cx, -0.22, cz);
    group.add(slab);

    // Overhead wooden ceiling beams for cozy craft workshop enclosure
    const beamOffsets = [-halfD * 0.45, halfD * 0.45];
    for (const bo of beamOffsets) {
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(rw + WALL_T * 2, 0.5, 0.44),
        mats.workbenchWood
      );
      beam.position.set(cx, roomH - 0.3, cz + bo);
      group.add(beam);
    }

    // 2. Build all 4 walls (solid + window OR doorway + connector tunnel to cell boundary!)
    for (const dir of ALL_DIRS) {
      const isConnected = node.connections.has(dir);
      const isNS = dir === 'N' || dir === 'S';
      const sign = dir === 'S' || dir === 'E' ? 1 : -1;

      if (isNS) {
        const wallZ = cz + sign * (halfD + WALL_T / 2);
        if (!isConnected) {
          addWorkshopWall(cx, wallZ, rw + WALL_T * 2, roomH, WALL_T);
          if (rw >= 12) {
            addWorkshopWindow(
              cx,
              Math.min(6.0, roomH - 2.2),
              cz + sign * (halfD - 0.05),
              dir === 'N' ? 0 : Math.PI
            );
          }
        } else {
          // Left & Right wall piers around central DOOR_W opening
          const pierW = (rw - DOOR_W) / 2 + WALL_T;
          addWorkshopWall(cx - DOOR_W / 2 - pierW / 2, wallZ, pierW, roomH, WALL_T);
          addWorkshopWall(cx + DOOR_W / 2 + pierW / 2, wallZ, pierW, roomH, WALL_T);

          // Upper lintel above doorway
          const lintelH = Math.max(0.8, roomH - DOOR_H);
          const lintel = new THREE.Mesh(
            new THREE.BoxGeometry(DOOR_W + 0.2, lintelH, WALL_T),
            mats.workbenchWood
          );
          lintel.position.set(cx, DOOR_H + lintelH / 2, wallZ);
          lintel.receiveShadow = true;
          group.add(lintel);
          shootableMeshes.push(lintel);
          registerBoxCollider(cx, DOOR_H, wallZ, DOOR_W + 0.2, lintelH, WALL_T, true);

          // Seamless bridge tunnel from doorway edge to cell boundary (cz + sign * HALF_CELL)
          const innerEdge = halfD + WALL_T;
          const tunnelLen = Math.max(0.2, HALF_CELL - innerEdge);
          if (tunnelLen > 0.1) {
            const tMidZ = cz + sign * (innerEdge + tunnelLen / 2);
            const tWallT = 0.5;
            addWorkshopWall(cx - DOOR_W / 2 - tWallT / 2, tMidZ, tWallT, DOOR_H + 0.6, tunnelLen + 0.2);
            addWorkshopWall(cx + DOOR_W / 2 + tWallT / 2, tMidZ, tWallT, DOOR_H + 0.6, tunnelLen + 0.2);

            const tCeil = new THREE.Mesh(
              new THREE.BoxGeometry(DOOR_W + tWallT * 2, 0.45, tunnelLen + 0.2),
              mats.workbenchWood
            );
            tCeil.position.set(cx, DOOR_H + 0.22, tMidZ);
            group.add(tCeil);
          }
        }
      } else {
        // East / West walls
        const wallX = cx + sign * (halfW + WALL_T / 2);
        if (!isConnected) {
          addWorkshopWall(wallX, cz, WALL_T, roomH, rd + WALL_T * 2);
          if (rd >= 12) {
            addWorkshopWindow(
              cx + sign * (halfW - 0.05),
              Math.min(6.0, roomH - 2.2),
              cz,
              dir === 'W' ? Math.PI / 2 : -Math.PI / 2
            );
          }
        } else {
          const pierD = (rd - DOOR_W) / 2 + WALL_T;
          addWorkshopWall(wallX, cz - DOOR_W / 2 - pierD / 2, WALL_T, roomH, pierD);
          addWorkshopWall(wallX, cz + DOOR_W / 2 + pierD / 2, WALL_T, roomH, pierD);

          const lintelH = Math.max(0.8, roomH - DOOR_H);
          const lintel = new THREE.Mesh(
            new THREE.BoxGeometry(WALL_T, lintelH, DOOR_W + 0.2),
            mats.workbenchWood
          );
          lintel.position.set(wallX, DOOR_H + lintelH / 2, cz);
          lintel.receiveShadow = true;
          group.add(lintel);
          shootableMeshes.push(lintel);
          registerBoxCollider(wallX, DOOR_H, cz, WALL_T, lintelH, DOOR_W + 0.2, true);

          // Seamless bridge tunnel from doorway edge to cell boundary (cx + sign * HALF_CELL)
          const innerEdge = halfW + WALL_T;
          const tunnelLen = Math.max(0.2, HALF_CELL - innerEdge);
          if (tunnelLen > 0.1) {
            const tMidX = cx + sign * (innerEdge + tunnelLen / 2);
            const tWallT = 0.5;
            addWorkshopWall(tMidX, cz - DOOR_W / 2 - tWallT / 2, tunnelLen + 0.2, DOOR_H + 0.6, tWallT);
            addWorkshopWall(tMidX, cz + DOOR_W / 2 + tWallT / 2, tunnelLen + 0.2, DOOR_H + 0.6, tWallT);

            const tCeil = new THREE.Mesh(
              new THREE.BoxGeometry(tunnelLen + 0.2, 0.45, DOOR_W + tWallT * 2),
              mats.workbenchWood
            );
            tCeil.position.set(tMidX, DOOR_H + 0.22, cz);
            group.add(tCeil);
          }
        }
      }
    }

    // 3. Directional Floor Chevron & Sliding Blast Gate toward Next Main Room
    if (node.nextMainDir) {
      const d = node.nextMainDir;
      const dVec = DIR_DELTA[d];
      const chevDist = (d === 'N' || d === 'S' ? halfD : halfW) - 1.6;
      addFloorChevron(cx + dVec.dx * chevDist, cz + dVec.dz * chevDist, d);

      // Place a locked sliding blast door at the boundary after every main combat sector (not start room!)
      if (node.mainStepIndex >= 1 && node.mainStepIndex < mainCombatIds.length) {
        const isBossGate = node.mainStepIndex === mainCombatIds.length - 1;
        const gateX = cx + dVec.dx * HALF_CELL;
        const gateZ = cz + dVec.dz * HALF_CELL;
        const isNS = d === 'N' || d === 'S';

        const closedY = DOOR_H / 2;
        const openY = DOOR_H + DOOR_H * 0.46;

        const doorGeo = isNS
          ? new THREE.BoxGeometry(DOOR_W - 0.08, DOOR_H, 0.36)
          : new THREE.BoxGeometry(0.36, DOOR_H, DOOR_W - 0.08);
        const doorMesh = new THREE.Mesh(
          doorGeo,
          isBossGate ? mats.cardboardDark : mats.cardboardStamped
        );
        doorMesh.position.set(gateX, closedY, gateZ);
        doorMesh.castShadow = true;
        doorMesh.receiveShadow = true;

        const stripeGeo = isNS
          ? new THREE.BoxGeometry(DOOR_W - 0.04, 0.34, 0.4)
          : new THREE.BoxGeometry(0.4, 0.34, DOOR_W - 0.04);
        const stripeMat = isBossGate ? mats.markerRed : mats.packingTapeYellow;
        const sTop = new THREE.Mesh(stripeGeo, stripeMat);
        sTop.position.y = 0.72;
        const sBot = sTop.clone();
        sBot.position.y = -0.72;
        doorMesh.add(sTop, sBot);

        // Door frame trim + glowing red/green status strip on both sides
        const statusMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        ownedMaterials.push(statusMat);
        const statusGeo = isNS
          ? new THREE.BoxGeometry(DOOR_W * 0.62, 0.2, 0.78)
          : new THREE.BoxGeometry(0.78, 0.2, DOOR_W * 0.62);
        const statusBar = new THREE.Mesh(statusGeo, statusMat);
        statusBar.position.set(gateX, DOOR_H + 0.14, gateZ);
        group.add(doorMesh, statusBar);
        shootableMeshes.push(doorMesh);

        const collider = registerBoxCollider(
          gateX,
          0,
          gateZ,
          isNS ? DOOR_W : 0.62,
          DOOR_H,
          isNS ? 0.62 : DOOR_W,
          true
        );

        gates.push({
          roomId: node.id,
          mainStepIndex: node.mainStepIndex,
          gx: node.gx,
          gz: node.gz,
          dir: d,
          centerX: gateX,
          centerZ: gateZ,
          doorMesh,
          statusMat,
          collider,
          closedY,
          openY,
          isOpen: false,
        });
      }
    }

    // 4. Room-Archetype Specific Cover, Props, Pickups & Tactical Enemies
    const isNearDoorPad = (lx: number, lz: number, pad = 3.2): boolean => {
      for (const d of node.connections) {
        const dx = DIR_DELTA[d].dx;
        const dz = DIR_DELTA[d].dz;
        const doorX = dx * halfW;
        const doorZ = dz * halfD;
        if (Math.hypot(lx - doorX, lz - doorZ) < pad) return true;
      }
      return false;
    };

    const tryPlaceCrate = (
      lx: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      variant: BoxCfg['variant'],
      openFlaps = false,
      isWall = false
    ) => {
      if (Math.abs(lx) + w / 2 > halfW - 0.5 || Math.abs(lz) + d / 2 > halfD - 0.5) return;
      if (isNearDoorPad(lx, lz, 3.1 + Math.max(w, d) * 0.35)) return;
      if (hitsExistingCollider(cx + lx, cz + lz, Math.min(w, d) * 0.42)) return;
      addCardboardBox({ x: cx + lx, y: 0, z: cz + lz, w, h, d, variant, openFlaps, isWall });
    };

    const tryPlaceProp = (
      lx: number,
      lz: number,
      footW: number,
      footD: number,
      placeFn: (wx: number, wz: number) => void,
      doorPadBoost = 3.05
    ) => {
      if (Math.abs(lx) + footW / 2 > halfW - 0.48 || Math.abs(lz) + footD / 2 > halfD - 0.48) return;
      if (isNearDoorPad(lx, lz, doorPadBoost + Math.max(footW, footD) * 0.3)) return;
      if (hitsExistingCollider(cx + lx, cz + lz, Math.min(footW, footD) * 0.38)) return;
      placeFn(cx + lx, cz + lz);
    };

    // Helper: Orient room-local (along-entry, side-perpendicular) coordinates to world offsets
    const entryDir = node.entryDir ?? 'S';
    const entryIsNS = entryDir === 'N' || entryDir === 'S';
    const toRoomOffset = (along: number, side: number): [number, number] =>
      entryIsNS ? [side, along] : [along, side];
    const axisAlong: 'x' | 'z' = entryIsNS ? 'z' : 'x';
    const axisAcross: 'x' | 'z' = entryIsNS ? 'x' : 'z';

    const buildFinaleGoalPlatform = () => {
      const opp = OPPOSITE_DIR[entryDir];
      const gShift = 4.4;
      const gxPos = cx + DIR_DELTA[opp].dx * gShift;
      const gzPos = cz + DIR_DELTA[opp].dz * gShift;
      goalPosition = new THREE.Vector3(gxPos, 0, gzPos);

      const goalGroup = new THREE.Group();
      goalGroup.position.copy(goalPosition);

      const padBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 4.4), mats.workbenchWood);
      padBase.position.y = 0.07;
      padBase.receiveShadow = true;

      goalPadMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });
      ownedMaterials.push(goalPadMat);
      const padInner = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.04, 3.8), goalPadMat);
      padInner.position.y = 0.15;

      const corners: Array<[number, number]> = [
        [-1.95, -1.95],
        [1.95, -1.95],
        [-1.95, 1.95],
        [1.95, 1.95],
      ];
      for (const [px, pz] of corners) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.11, 2.1, 8),
          mats.packingTapeYellow
        );
        post.position.set(px, 1.05, pz);
        post.castShadow = true;
        goalGroup.add(post);
      }

      goalRingMesh = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.085, 10, 26), goalPadMat);
      goalRingMesh.rotation.x = Math.PI / 2;
      goalRingMesh.position.y = 2.05;
      goalGroup.add(padBase, padInner, goalRingMesh);
      group.add(goalGroup);

      // Emergency mid-fight supplies in finale corners (1 medkit + 1 ammo)
      const medPos = new THREE.Vector3(cx - 6.8, 0.52, cz + 6.2);
      const ammoPos = new THREE.Vector3(cx + 6.8, 0.52, cz + 6.2);
      pickupSpawns.push({
        kind: 'medkit',
        position: medPos,
        isMainPathMedkit: true,
      });
      pickupSpawns.push({ kind: 'ammo', position: ammoPos });
    };

    // -------------------- 3 START ROOMS (Flat y=0, Player spawns at 0,0,2.8) --------------------
    if (node.archetype === 'start') {
      tryPlaceCrate(-3.6, 2.2, 2.0, 1.45, 2.0, 'stamped', true);
      tryPlaceCrate(3.6, 1.8, 1.9, 1.15, 2.1, 'light', false);
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx - 2.6, 0.52, cz - 1.6) });
    } else if (node.archetype === 'start_desk') {
      // Desk-giant start: hardcover book stack + wooden ruler guide + pink/blue eraser
      tryPlaceProp(-3.8, 1.8, 2.4, 2.0, (wx, wz) => addGiantBookStack(wx, wz, 2.4, 2.0, 3, 0, 0.08));
      tryPlaceProp(3.8, 1.4, 2.3, 1.4, (wx, wz) => addGiantEraser(wx, wz, 2.3, 1.25, 1.4, 'x'));
      tryPlaceProp(-3.6, -2.2, 0.72, 3.2, (wx, wz) => addGiantRulerBarrier(wx, wz, 3.2, 1.32, 'z'), 2.2);
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx + 2.6, 0.52, cz - 1.8) });
    } else if (node.archetype === 'start_drafting') {
      // Drafting board start: giant metallic sharpener + yellow sticky note block + flanking pencils
      tryPlaceProp(-3.7, 1.6, 2.5, 2.0, (wx, wz) => addGiantSharpener(wx, wz, 0.42, 0.92));
      tryPlaceProp(3.9, 1.9, 2.0, 2.0, (wx, wz) => addGiantStickyNoteBlock(wx, wz, 2.0, 1.28));
      tryPlaceProp(-3.7, -3.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 3.6, true), 2.1);
      tryPlaceProp(3.7, -3.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 3.5, false), 2.1);
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx - 2.3, 0.52, cz - 1.5) });

    // -------------------- 12 MAIN COMBAT ROOMS (4 Classic + 8 Desk-Giant Tactical) --------------------
    } else if (node.archetype === 'corridor') {
      // Classic 1: Tight angled transit corridor
      tryPlaceCrate(-halfW + 1.8, -halfD + 2.1, 2.0, 1.65, 1.8, 'stamped', true);
      tryPlaceCrate(halfW - 1.8, halfD - 2.1, 2.0, 1.5, 1.8, 'dark', false);
      if (!isNearDoorPad(0, 0, 2.4)) {
        addCardboardBox({
          x: cx + (rng() > 0.5 ? 1.2 : -1.2),
          y: 0,
          z: cz,
          w: 2.2,
          h: 1.28,
          d: 1.4,
          variant: 'light',
        });
      }
    } else if (node.archetype === 'warehouse') {
      // Classic 2: Spacious 4-quadrant shipping depot + central tape roll
      tryPlaceCrate(-4.2, -3.6, 2.6, 2.1, 2.6, 'stamped', true);
      tryPlaceCrate(-2.2, -3.6, 1.2, 1.02, 1.4, 'light', false);
      tryPlaceCrate(4.4, -3.8, 2.6, 2.2, 2.6, 'base', false);
      tryPlaceCrate(-4.4, 4.0, 2.4, 1.8, 2.2, 'dark', true);
      tryPlaceCrate(4.2, 3.8, 2.6, 1.45, 2.0, 'light', false);
      addGiantTapeRoll(cx, cz, mats.packingTapeYellow, 1.18);
    } else if (node.archetype === 'baffle') {
      // Classic 3: Staggered tall cardboard dividers for close ambush duels
      const flip = rng() > 0.5 ? 1 : -1;
      tryPlaceCrate(-2.6 * flip, -2.5, 4.4, 3.2, 1.2, 'stamped', false, true);
      tryPlaceCrate(2.6 * flip, 2.5, 4.4, 3.2, 1.2, 'dark', false, true);
      tryPlaceCrate(4.2 * flip, -3.8, 2.0, 1.4, 1.8, 'light', true);
      tryPlaceCrate(-4.2 * flip, 3.8, 2.0, 1.4, 1.8, 'base', true);
    } else if (node.archetype === 'pillars') {
      // Classic 4: 4 giant glue-stick towers framing central low cover
      const offsets: Array<[number, number]> = [
        [-4.2, -4.2],
        [4.2, -4.2],
        [-4.2, 4.2],
        [4.2, 4.2],
      ];
      for (const [ox, oz] of offsets) {
        if (!isNearDoorPad(ox, oz, 3.3)) {
          addGlueStickTower(cx + ox, cz + oz);
        }
      }
      addCardboardBox({ x: cx, y: 0, z: cz, w: 3.0, h: 1.32, d: 1.6, variant: 'stamped', openFlaps: true });
    } else if (node.archetype === 'book_aisles') {
      // New 5: Three parallel flanking lanes carved by towering giant hardcover book walls
      const bookW = entryIsNS ? 2.1 : 3.2;
      const bookD = entryIsNS ? 3.2 : 2.1;
      const spots: Array<[number, number, number, number]> = [
        [-3.0, -3.5, 4, 0],
        [3.0, -3.5, 4, 1],
        [-3.0, 3.5, 4, 2],
        [3.0, 3.5, 4, 3],
      ];
      for (const [along, side, layers, col] of spots) {
        const [lx, lz] = toRoomOffset(along, side);
        tryPlaceProp(lx, lz, bookW, bookD, (wx, wz) =>
          addGiantBookStack(wx, wz, bookW, bookD, layers, col, 0)
        );
      }
      // Central low destructible crate + flank cross-cover crates
      const [c1x, c1z] = toRoomOffset(0, 0);
      tryPlaceCrate(c1x, c1z, 2.2, 1.28, 1.6, 'stamped', true);
      const [c2x, c2z] = toRoomOffset(0, -6.2);
      tryPlaceCrate(c2x, c2z, 1.7, 1.35, 1.7, 'light', false);
      const [c3x, c3z] = toRoomOffset(0, 6.2);
      tryPlaceCrate(c3x, c3z, 1.7, 1.35, 1.7, 'dark', false);
    } else if (node.archetype === 'ruler_avenue') {
      // New 6: Clean long ADS sightline lined by standing wooden rulers & staggered eraser cover
      const rulerLen = 4.2;
      const rFootW = axisAlong === 'x' ? rulerLen : 0.72;
      const rFootD = axisAlong === 'x' ? 0.72 : rulerLen;
      for (const [along, side] of [
        [-2.8, -3.8],
        [-2.8, 3.8],
        [2.8, -3.8],
        [2.8, 3.8],
      ] as Array<[number, number]>) {
        const [lx, lz] = toRoomOffset(along, side);
        tryPlaceProp(lx, lz, rFootW, rFootD, (wx, wz) =>
          addGiantRulerBarrier(wx, wz, rulerLen, 1.42, axisAlong)
        );
      }
      // Staggered half-wall erasers inside the avenue for Q/E peeking without blocking the central sightline
      const eW = axisAcross === 'x' ? 2.4 : 1.15;
      const eD = axisAcross === 'x' ? 1.15 : 2.4;
      const [e1x, e1z] = toRoomOffset(-2.6, -1.65);
      tryPlaceProp(e1x, e1z, eW, eD, (wx, wz) => addGiantEraser(wx, wz, eW, 1.28, eD, axisAcross));
      const [e2x, e2z] = toRoomOffset(2.6, 1.65);
      tryPlaceProp(e2x, e2z, eW, eD, (wx, wz) => addGiantEraser(wx, wz, eW, 1.28, eD, axisAcross));
      // Outer flank crates
      const [k1x, k1z] = toRoomOffset(0, -6.1);
      tryPlaceCrate(k1x, k1z, 1.9, 1.45, 1.9, 'stamped', true);
      const [k2x, k2z] = toRoomOffset(0, 6.1);
      tryPlaceCrate(k2x, k2z, 1.9, 1.45, 1.9, 'base', false);
    } else if (node.archetype === 'eraser_chokepoint') {
      // New 7: Fortified central chokepoint pinched by two huge two-tone rubber erasers + destructible crate plug
      const bigEW = axisAcross === 'x' ? 3.8 : 1.95;
      const bigED = axisAcross === 'x' ? 1.95 : 3.8;
      const [l1x, l1z] = toRoomOffset(0, -3.55);
      const [l2x, l2z] = toRoomOffset(0, 3.55);
      tryPlaceProp(l1x, l1z, bigEW, bigED, (wx, wz) =>
        addGiantEraser(wx, wz, bigEW, 2.35, bigED, axisAcross)
      );
      tryPlaceProp(l2x, l2z, bigEW, bigED, (wx, wz) =>
        addGiantEraser(wx, wz, bigEW, 2.35, bigED, axisAcross)
      );
      // Destructible crate barricade right inside the chokepoint gap (player can blast it open!)
      tryPlaceCrate(0, 0, 2.1, 1.38, 1.75, 'stamped', true);
      // Secondary forward/back angled crates for defenders & attackers
      const [b1x, b1z] = toRoomOffset(-4.0, -3.6);
      tryPlaceCrate(b1x, b1z, 2.0, 1.45, 1.9, 'dark', false);
      const [b2x, b2z] = toRoomOffset(4.0, 3.6);
      tryPlaceCrate(b2x, b2z, 2.0, 1.45, 1.9, 'light', true);
    } else if (node.archetype === 'sharpener_rotunda') {
      // New 8: Circular skirmish hall around a giant metallic pencil sharpener + 4 quadrant book shields
      const shYaw = Math.floor(rng() * 4) * (Math.PI / 2);
      addGiantSharpener(cx, cz, shYaw, 1.15);
      const quads: Array<[number, number, number]> = [
        [-4.5, -4.5, 0],
        [4.5, -4.5, 1],
        [-4.5, 4.5, 2],
        [4.5, 4.5, 3],
      ];
      for (const [qx, qz, col] of quads) {
        tryPlaceProp(qx, qz, 2.3, 2.1, (wx, wz) => addGiantBookStack(wx, wz, 2.3, 2.1, 3, col, 0.08));
      }
      // Subtle destructible flank crates near mid-edges
      const [m1x, m1z] = toRoomOffset(0, -5.6);
      tryPlaceCrate(m1x, m1z, 1.8, 1.35, 1.8, 'light', true);
      const [m2x, m2z] = toRoomOffset(0, 5.6);
      tryPlaceCrate(m2x, m2z, 1.8, 1.35, 1.8, 'stamped', false);
    } else if (node.archetype === 'notebook_trenches') {
      // New 9: Layered spiral-notebook cover trenches staggered perpendicular to entry
      const nbLen = 4.2;
      const nbFootW = axisAcross === 'x' ? nbLen : 0.72;
      const nbFootD = axisAcross === 'x' ? 0.72 : nbLen;
      const flip = rng() > 0.5 ? 1 : -1;
      const trenches: Array<[number, number]> = [
        [-3.4, -2.5 * flip],
        [0.0, 2.8 * flip],
        [3.4, -2.5 * flip],
      ];
      for (const [along, side] of trenches) {
        const [lx, lz] = toRoomOffset(along, side);
        tryPlaceProp(lx, lz, nbFootW, nbFootD, (wx, wz) =>
          addNotebookDivider(wx, wz, nbLen, 1.44, axisAcross)
        );
      }
      // Destructible cardboard trench extensions on opposite flanks
      const [t1x, t1z] = toRoomOffset(-3.2, 4.2 * flip);
      tryPlaceCrate(t1x, t1z, 2.2, 1.4, 2.0, 'stamped', true);
      const [t2x, t2z] = toRoomOffset(3.2, 4.2 * flip);
      tryPlaceCrate(t2x, t2z, 2.2, 1.4, 2.0, 'dark', false);
    } else if (node.archetype === 'pencil_forest') {
      // New 10: Dense grove of standing giant yellow hexagonal pencils — peak Q/E cover-leaning playground!
      const pencilSpots: Array<[number, number, boolean]> = [
        [-4.8, -4.6, true],
        [0.0, -4.2, false],
        [4.8, -4.6, true],
        [-3.2, 0.0, false],
        [3.2, 0.0, true],
        [-4.8, 4.6, false],
        [0.0, 4.2, true],
        [4.8, 4.6, false],
      ];
      for (const [px, pz, tipUp] of pencilSpots) {
        tryPlaceProp(
          px,
          pz,
          1.0,
          1.0,
          (wx, wz) => addGiantPencilColumn(wx, wz, 3.4 + rng() * 0.9, tipUp),
          2.65
        );
      }
      // Two low destructible crates for crouch-and-peek contrast
      tryPlaceCrate(-1.6, -1.6, 1.8, 1.25, 1.6, 'light', true);
      tryPlaceCrate(1.6, 1.6, 1.8, 1.25, 1.6, 'stamped', false);
    } else if (node.archetype === 'sticky_courtyard') {
      // New 11: Sunlit workshop plaza with huge central yellow Sticky-Note monolith + 4 diagonal corner lanes
      addGiantStickyNoteBlock(cx, cz, 3.4, 1.88);
      // Four outer corner eraser & crate shields
      tryPlaceProp(-4.7, -4.4, 2.3, 1.3, (wx, wz) => addGiantEraser(wx, wz, 2.3, 1.42, 1.3, 'x'));
      tryPlaceProp(4.7, 4.4, 2.3, 1.3, (wx, wz) => addGiantEraser(wx, wz, 2.3, 1.42, 1.3, 'x'));
      tryPlaceCrate(4.7, -4.4, 2.3, 1.65, 2.1, 'stamped', true);
      tryPlaceCrate(-4.7, 4.4, 2.3, 1.65, 2.1, 'dark', false);
    } else if (node.archetype === 'clip_gallery') {
      // New 12: Twin monumental binder-clip arches framing two parallel crossfire alleys
      const archSpan = 3.8;
      const [a1x, a1z] = toRoomOffset(-3.2, 0);
      const [a2x, a2z] = toRoomOffset(3.2, 0);
      const archFootW = axisAcross === 'x' ? archSpan + 0.9 : 1.0;
      const archFootD = axisAcross === 'x' ? 1.0 : archSpan + 0.9;
      tryPlaceProp(a1x, a1z, archFootW, archFootD, (wx, wz) =>
        addBinderClipArch(wx, wz, archSpan, axisAcross),
        2.5
      );
      tryPlaceProp(a2x, a2z, archFootW, archFootD, (wx, wz) =>
        addBinderClipArch(wx, wz, archSpan, axisAcross),
        2.5
      );
      // Central waist-high book barricade splitting left & right firing lanes
      const midW = axisAlong === 'x' ? 3.0 : 1.8;
      const midD = axisAlong === 'x' ? 1.8 : 3.0;
      tryPlaceProp(0, 0, midW, midD, (wx, wz) =>
        addGiantBookStack(wx, wz, midW, midD, 2, 1, 0)
      );
      // Side rulers lining the outer walls
      const sideRLen = 3.6;
      const srW = axisAlong === 'x' ? sideRLen : 0.72;
      const srD = axisAlong === 'x' ? 0.72 : sideRLen;
      const [s1x, s1z] = toRoomOffset(0, -5.6);
      const [s2x, s2z] = toRoomOffset(0, 5.6);
      tryPlaceProp(s1x, s1z, srW, srD, (wx, wz) => addGiantRulerBarrier(wx, wz, sideRLen, 1.38, axisAlong));
      tryPlaceProp(s2x, s2z, srW, srD, (wx, wz) => addGiantRulerBarrier(wx, wz, sideRLen, 1.38, axisAlong));

    // -------------------- 3 SIDE SUPPLY ROOMS (Guaranteed Medkit + Ammo!) --------------------
    } else if (node.archetype === 'supply') {
      tryPlaceCrate(-3.4, -3.2, 2.1, 1.6, 2.0, 'stamped', true);
      tryPlaceCrate(3.4, -3.2, 2.0, 1.9, 1.9, 'light', false);
      tryPlaceCrate(-3.4, 3.2, 2.0, 1.35, 1.9, 'base', true);
      tryPlaceCrate(3.4, 3.2, 2.1, 1.5, 2.0, 'dark', false);
      pickupSpawns.push({ kind: 'medkit', position: new THREE.Vector3(cx - 1.3, 0.52, cz) });
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx + 1.3, 0.52, cz) });
    } else if (node.archetype === 'supply_bookshelf') {
      // Cozy book-stack alcove hiding supplies behind a rubber eraser barrier
      tryPlaceProp(-3.5, -3.4, 2.2, 2.0, (wx, wz) => addGiantBookStack(wx, wz, 2.2, 2.0, 4, 0, 0.05));
      tryPlaceProp(3.5, -3.4, 2.2, 2.0, (wx, wz) => addGiantBookStack(wx, wz, 2.2, 2.0, 3, 2, -0.08));
      tryPlaceProp(-3.5, 3.4, 2.2, 1.3, (wx, wz) => addGiantEraser(wx, wz, 2.2, 1.32, 1.3, 'x'));
      tryPlaceCrate(3.5, 3.4, 2.0, 1.4, 2.0, 'stamped', true);
      pickupSpawns.push({ kind: 'medkit', position: new THREE.Vector3(cx - 1.35, 0.52, cz - 0.5) });
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx + 1.35, 0.52, cz + 0.5) });
    } else if (node.archetype === 'supply_pencilbox') {
      // Giant pencil-box depot with yellow sticky notes, pencils & wooden ruler
      tryPlaceProp(-3.6, -3.5, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 3.5, true), 2.3);
      tryPlaceProp(3.6, -3.5, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 3.4, false), 2.3);
      tryPlaceProp(-3.5, 3.3, 2.1, 2.1, (wx, wz) => addGiantStickyNoteBlock(wx, wz, 2.1, 1.38));
      tryPlaceCrate(3.5, 3.3, 2.0, 1.5, 1.9, 'light', true);
      pickupSpawns.push({ kind: 'medkit', position: new THREE.Vector3(cx, 0.52, cz - 1.3) });
      pickupSpawns.push({ kind: 'ammo', position: new THREE.Vector3(cx, 0.52, cz + 1.3) });

    // -------------------- 3 BOSS / FINALE HALLS --------------------
    } else if (node.archetype === 'finale') {
      // Finale 1: Classic Chef-Werkbank cardboard & twin giant tape-roll arena
      tryPlaceCrate(-5.2, -3.8, 2.8, 2.1, 2.4, 'stamped', true);
      tryPlaceCrate(5.2, -3.8, 2.8, 2.1, 2.4, 'stamped', true);
      tryPlaceCrate(-5.0, 4.2, 2.6, 1.8, 2.2, 'dark', false);
      tryPlaceCrate(5.0, 4.2, 2.6, 1.8, 2.2, 'dark', false);
      addGiantTapeRoll(cx - 5.4, cz + 0.2, mats.packingTapeYellow, 1.18);
      addGiantTapeRoll(cx + 5.4, cz + 0.2, mats.packingTapeTan, 1.18);
      buildFinaleGoalPlatform();
    } else if (node.archetype === 'finale_library') {
      // Finale 2: Grand Chef-Bibliothek with symmetric encyclopedia fortress wings & flank erasers
      tryPlaceProp(-5.3, -4.0, 2.8, 2.4, (wx, wz) => addGiantBookStack(wx, wz, 2.8, 2.4, 4, 0, 0.06));
      tryPlaceProp(5.3, -4.0, 2.8, 2.4, (wx, wz) => addGiantBookStack(wx, wz, 2.8, 2.4, 4, 1, -0.06));
      tryPlaceProp(-5.4, 0.3, 1.5, 3.0, (wx, wz) => addGiantEraser(wx, wz, 1.5, 1.58, 3.0, 'z'));
      tryPlaceProp(5.4, 0.3, 1.5, 3.0, (wx, wz) => addGiantEraser(wx, wz, 1.5, 1.58, 3.0, 'z'));
      tryPlaceCrate(-5.0, 4.4, 2.5, 1.65, 2.2, 'stamped', true);
      tryPlaceCrate(5.0, 4.4, 2.5, 1.65, 2.2, 'dark', true);
      buildFinaleGoalPlatform();
    } else if (node.archetype === 'finale_drafting') {
      // Finale 3: Meister-Schreibtisch with 4 colossal corner pencils, twin rulers & central sharpener shield
      tryPlaceProp(-5.8, -5.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 4.4, true), 2.5);
      tryPlaceProp(5.8, -5.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 4.4, true), 2.5);
      tryPlaceProp(-5.8, 5.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 4.2, false), 2.5);
      tryPlaceProp(5.8, 5.2, 1.0, 1.0, (wx, wz) => addGiantPencilColumn(wx, wz, 4.2, false), 2.5);
      tryPlaceProp(-5.4, 0.0, 0.72, 4.4, (wx, wz) => addGiantRulerBarrier(wx, wz, 4.4, 1.52, 'z'));
      tryPlaceProp(5.4, 0.0, 0.72, 4.4, (wx, wz) => addGiantRulerBarrier(wx, wz, 4.4, 1.52, 'z'));
      const shFootW = entryIsNS ? 2.6 : 2.1;
      const shFootD = entryIsNS ? 2.1 : 2.6;
      tryPlaceProp(0, 0, shFootW, shFootD, (wx, wz) => addGiantSharpener(wx, wz, entryIsNS ? 0 : Math.PI / 2, 1.05));
      tryPlaceCrate(-3.8, 3.6, 2.2, 1.5, 1.9, 'light', true);
      tryPlaceCrate(3.8, 3.6, 2.2, 1.5, 1.9, 'stamped', true);
      buildFinaleGoalPlatform();
    }

    // Tactical main-path supply discipline: ammo at regular checkpoints, only 1 midpoint medkit on main path
    // (Side supply rooms keep guaranteed medkits so detours feel genuinely worthwhile!)
    const midpointStep = Math.max(2, Math.ceil(mainCombatIds.length / 2));
    if (!node.isSideRoom && node.mainStepIndex >= 2 && !isFinaleArchetype(node.archetype)) {
      const entry = node.entryDir ?? 'S';
      const eVec = DIR_DELTA[entry];
      const perpX = -eVec.dz;
      const perpZ = eVec.dx;
      const entryDist = (entry === 'N' || entry === 'S' ? halfD : halfW) - 2.1;
      const basePos = new THREE.Vector3(cx + eVec.dx * entryDist, 0.52, cz + eVec.dz * entryDist);
      const ammoPos = new THREE.Vector3(basePos.x + perpX * 2.1, 0.52, basePos.z + perpZ * 2.1);
      const medPos = new THREE.Vector3(basePos.x - perpX * 2.1, 0.52, basePos.z - perpZ * 2.1);
      if (node.mainStepIndex % 2 === 0 && !hitsExistingCollider(ammoPos.x, ammoPos.z, 0.6)) {
        pickupSpawns.push({ kind: 'ammo', position: ammoPos });
      }
      if (node.mainStepIndex === midpointStep && !hitsExistingCollider(medPos.x, medPos.z, 0.6)) {
        pickupSpawns.push({ kind: 'medkit', position: medPos, isMainPathMedkit: true });
      }
    }

    // 5. Place Tactical Enemies Tailored to Room Archetype & Entry Direction
    if (!isStartArchetype(node.archetype)) {
      const entry = node.entryDir ?? 'S';
      // Face toward the incoming doorway by default!
      const faceEntryYaw = DIR_DELTA[entry].yaw;
      const placedInRoom: THREE.Vector3[] = [];

      const findClearSpot = (prefX: number, prefZ: number, radius: number): THREE.Vector3 => {
        const candidates: Array<[number, number]> = [
          [prefX, prefZ],
          [prefX + 1.8, prefZ],
          [prefX - 1.8, prefZ],
          [prefX, prefZ + 1.8],
          [prefX, prefZ - 1.8],
          [prefX + 2.8, prefZ + 1.4],
          [prefX - 2.8, prefZ - 1.4],
          [0, 0],
          [2.4, 0],
          [-2.4, 0],
          [0, 2.4],
          [0, -2.4],
        ];
        for (const [lx, lz] of candidates) {
          const clampedX = THREE.MathUtils.clamp(lx, -halfW + 1.5, halfW - 1.5);
          const clampedZ = THREE.MathUtils.clamp(lz, -halfD + 1.5, halfD - 1.5);
          const wx = cx + clampedX;
          const wz = cz + clampedZ;
          if (hitsExistingCollider(wx, wz, radius + 0.25)) continue;
          if (placedInRoom.some((p) => Math.hypot(p.x - wx, p.z - wz) < 2.2)) continue;
          const v = new THREE.Vector3(wx, 0, wz);
          placedInRoom.push(v);
          return v;
        }
        const fallback = new THREE.Vector3(cx, 0, cz);
        placedInRoom.push(fallback);
        return fallback;
      };

      const addRoomEnemy = (
        type: EnemyArchetype,
        role: EnemyBehaviorRole,
        prefLx: number,
        prefLz: number,
        isBoss = false,
        patrolDelta?: [number, number]
      ) => {
        const rad = type === 'brute' ? (isBoss ? 1.0 : 0.85) : 0.62;
        const pos = findClearSpot(prefLx, prefLz, rad);
        let patrolEnd: THREE.Vector3 | undefined;
        if (patrolDelta) {
          const px = THREE.MathUtils.clamp(pos.x + patrolDelta[0], cx - halfW + 1.6, cx + halfW - 1.6);
          const pz = THREE.MathUtils.clamp(pos.z + patrolDelta[1], cz - halfD + 1.6, cz + halfD - 1.6);
          if (!hitsExistingCollider(px, pz, rad + 0.2)) {
            patrolEnd = new THREE.Vector3(px, 0, pz);
          }
        }
        enemySpawns.push({
          roomId: node.id,
          type,
          role,
          position: pos,
          facingYaw: faceEntryYaw,
          patrolEnd,
          isBoss,
        });
      };

      const oppVec = DIR_DELTA[OPPOSITE_DIR[entry]];
      const sideX = -oppVec.dz;
      const sideZ = oppVec.dx;

      if (isSupplyArchetype(node.archetype)) {
        // 2 surprise guards protecting all 3 side supply room variants
        addRoomEnemy('origami', 'ambush', sideX * 2.4, sideZ * 2.4);
        addRoomEnemy('runner', 'guard', oppVec.dx * 2.5 - sideX * 1.8, oppVec.dz * 2.5 - sideZ * 1.8);
      } else if (isFinaleArchetype(node.archetype)) {
        // Finale encounter across all 3 Boss Halls: Patrol + 2 Flankers + Guard + Heavy Brute + Ober-Paket-Boss!
        addRoomEnemy('runner', 'patrol', -sideX * 2.8, -sideZ * 2.8, false, [sideX * 5.6, sideZ * 5.6]);
        addRoomEnemy('origami', 'flank', sideX * 6.0, sideZ * 6.0);
        addRoomEnemy('origami', 'flank', -sideX * 6.0, -sideZ * 6.0);
        addRoomEnemy('runner', 'guard', oppVec.dx * 1.5, oppVec.dz * 1.5);
        addRoomEnemy('brute', 'suppress', oppVec.dx * 3.8 + sideX * 3.2, oppVec.dz * 3.8 + sideZ * 3.2);
        addRoomEnemy('brute', 'boss', oppVec.dx * 2.2 - sideX * 1.2, oppVec.dz * 2.2 - sideZ * 1.2, true);
      } else {
        // Scaled tactical squad tailored to the combat room's layout archetype
        const difficulty = node.mainStepIndex; // 1..N-1
        const isAmbushLayout =
          node.archetype === 'baffle' ||
          node.archetype === 'book_aisles' ||
          node.archetype === 'eraser_chokepoint' ||
          node.archetype === 'pencil_forest';
        const isSightlineLayout =
          node.archetype === 'ruler_avenue' ||
          node.archetype === 'clip_gallery' ||
          node.archetype === 'notebook_trenches';

        addRoomEnemy(
          'runner',
          'patrol',
          -sideX * (isSightlineLayout ? 3.2 : 2.4) + oppVec.dx * (isSightlineLayout ? 1.2 : 0),
          -sideZ * (isSightlineLayout ? 3.2 : 2.4) + oppVec.dz * (isSightlineLayout ? 1.2 : 0),
          false,
          [sideX * 4.8, sideZ * 4.8]
        );
        addRoomEnemy(
          'origami',
          isAmbushLayout ? 'ambush' : 'flank',
          sideX * (halfW * 0.56),
          sideZ * (halfD * 0.56)
        );
        addRoomEnemy(
          'runner',
          'guard',
          oppVec.dx * (isSightlineLayout ? 4.4 : 3.4) - sideX * 2.0,
          oppVec.dz * (isSightlineLayout ? 4.4 : 3.4) - sideZ * 2.0
        );

        if (difficulty >= 2) {
          addRoomEnemy(
            'brute',
            'suppress',
            oppVec.dx * 4.4 + sideX * 2.4,
            oppVec.dz * 4.4 + sideZ * 2.4
          );
        }
        if (difficulty >= 3) {
          addRoomEnemy(
            'origami',
            isAmbushLayout ? 'ambush' : 'flank',
            -sideX * (halfW * 0.55) + oppVec.dx * 1.4,
            -sideZ * (halfD * 0.55) + oppVec.dz * 1.4
          );
        }
        if (difficulty >= 4) {
          addRoomEnemy(
            'brute',
            'suppress',
            oppVec.dx * 4.8 - sideX * 2.8,
            oppVec.dz * 4.8 - sideZ * 2.8
          );
        }
      }
    }
  }

  // Build scenic menu camera waypoints along the first 3 main rooms
  const menuCameraPath: THREE.Vector3[] = [];
  const mainOrdered = rooms
    .filter((r) => !r.isSideRoom)
    .sort((a, b) => a.mainStepIndex - b.mainStepIndex);
  for (let i = 0; i < Math.min(3, mainOrdered.length); i++) {
    menuCameraPath.push(new THREE.Vector3(mainOrdered[i].centerX, 3.2, mainOrdered[i].centerZ));
  }
  if (menuCameraPath.length < 2) {
    menuCameraPath.push(new THREE.Vector3(0, 3.2, 0), new THREE.Vector3(0, 3.2, -20));
  }

  const dispose = () => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const geo = (obj as THREE.Mesh).geometry;
        if (geo && !disposedGeos.has(geo)) {
          disposedGeos.add(geo);
          geo.dispose();
        }
      }
    });
    ownedMaterials.forEach((m) => m.dispose());
  };

  return {
    seed: seed.trim().toUpperCase() || 'KARTON-1',
    size,
    cellSize: CELL_SIZE,
    group,
    colliders,
    shootableMeshes,
    destructibleCrates,
    rooms,
    mainCombatRoomIds: mainCombatIds,
    gates,
    enemySpawns,
    pickupSpawns,
    playerStart: new THREE.Vector3(0, 0, 2.8),
    playerStartYaw: 0, // Facing North (-Z) straight into Room 1
    goalPosition,
    goalRingMesh,
    goalPadMat,
    menuCameraPath,
    worldBounds: {
      minX: minWorldX,
      maxX: maxWorldX,
      minZ: minWorldZ,
      maxZ: maxWorldZ,
    },
    dispose,
  };
}
