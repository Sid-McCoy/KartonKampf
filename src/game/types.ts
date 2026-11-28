import * as THREE from 'three';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover' | 'victory';

export type WeaponId = 'blaster' | 'shotgun' | 'mg';

export type SoundProfile = 'blaster' | 'shotgun' | 'mg' | 'silenced' | 'sniper';

export type EnemyArchetype = 'runner' | 'origami' | 'brute';

export type EnemyBehaviorRole =
  | 'patrol'
  | 'guard'
  | 'flank'
  | 'ambush'
  | 'suppress'
  | 'boss';

export type EnemyAiState =
  | 'patrol'
  | 'guard'
  | 'ambush'
  | 'suspicious'
  | 'investigate'
  | 'search'
  | 'combat'
  | 'seek_cover'
  | 'in_cover'
  | 'peek_fire'
  | 'suppress'
  | 'advance'
  | 'cover'
  | 'retreat';

export type LevelSize = 'short' | 'medium' | 'long';

export type CardinalDir = 'N' | 'S' | 'E' | 'W';

export type RoomArchetype =
  // 3 Start rooms
  | 'start'
  | 'start_desk'
  | 'start_drafting'
  // 12 Main combat rooms (4 classic + 8 desk-giant tactical rooms)
  | 'corridor'
  | 'warehouse'
  | 'baffle'
  | 'pillars'
  | 'book_aisles'
  | 'ruler_avenue'
  | 'eraser_chokepoint'
  | 'sharpener_rotunda'
  | 'notebook_trenches'
  | 'pencil_forest'
  | 'sticky_courtyard'
  | 'clip_gallery'
  // 3 Side supply rooms
  | 'supply'
  | 'supply_bookshelf'
  | 'supply_pencilbox'
  // 3 Boss / Finale halls
  | 'finale'
  | 'finale_library'
  | 'finale_drafting';

export type RoomCategory = 'start' | 'combat' | 'supply' | 'finale';

export function isStartArchetype(archetype: RoomArchetype): boolean {
  return archetype === 'start' || archetype === 'start_desk' || archetype === 'start_drafting';
}

export function isSupplyArchetype(archetype: RoomArchetype): boolean {
  return archetype === 'supply' || archetype === 'supply_bookshelf' || archetype === 'supply_pencilbox';
}

export function isFinaleArchetype(archetype: RoomArchetype): boolean {
  return archetype === 'finale' || archetype === 'finale_library' || archetype === 'finale_drafting';
}

export function getRoomCategory(archetype: RoomArchetype): RoomCategory {
  if (isStartArchetype(archetype)) return 'start';
  if (isSupplyArchetype(archetype)) return 'supply';
  if (isFinaleArchetype(archetype)) return 'finale';
  return 'combat';
}

export interface WeaponSpec {
  id: WeaponId;
  slot: 1 | 2 | 3;
  name: string;
  shortName: string;
  description: string;
  magSize: number;
  maxReserve: number; // -1 for infinite
  startReserve: number;
  fireRate: number; // shots per second
  reloadTime: number; // seconds
  damage: number;
  pellets: number;
  spread: number; // radians
  automatic: boolean;
  recoilKick: number;
  recoilPitch: number;
  range: number; // Effective full-damage range in meters
  maxRange: number; // Maximum falloff & raycast range in meters
  minDamageFactor: number; // Minimum damage ratio at maxRange (e.g. 0.42)
  tracerColor: number;
  soundProfile: SoundProfile;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  blaster: {
    id: 'blaster',
    slot: 1,
    name: 'Gummiband-Blaster',
    shortName: 'Blaster',
    description: 'Präzise Einzelschüsse, unbegrenzte Gummibänder',
    magSize: 18,
    maxReserve: -1,
    startReserve: -1,
    fireRate: 4.5,
    reloadTime: 1.05,
    damage: 36,
    pellets: 1,
    spread: 0.008,
    automatic: false,
    recoilKick: 0.09,
    recoilPitch: 0.025,
    range: 12,
    maxRange: 20,
    minDamageFactor: 0.42,
    tracerColor: 0xeab308,
    soundProfile: 'blaster',
  },
  shotgun: {
    id: 'shotgun',
    slot: 2,
    name: 'Papier-Schrotflinte',
    shortName: 'Schrotflinte',
    description: '6 Papierkugeln pro Schuss, stark im Nahkampf',
    magSize: 6,
    maxReserve: 30,
    startReserve: 18,
    fireRate: 1.25,
    reloadTime: 1.5,
    damage: 20,
    pellets: 6,
    spread: 0.068,
    automatic: false,
    recoilKick: 0.22,
    recoilPitch: 0.055,
    range: 5,
    maxRange: 11,
    minDamageFactor: 0.28,
    tracerColor: 0xf5f0e1,
    soundProfile: 'shotgun',
  },
  mg: {
    id: 'mg',
    slot: 3,
    name: 'Papp-MG',
    shortName: 'Papp-MG',
    description: 'Schnelles Dauerfeuer aus der Pappröhre',
    magSize: 40,
    maxReserve: 160,
    startReserve: 80,
    fireRate: 10.5,
    reloadTime: 1.75,
    damage: 21,
    pellets: 1,
    spread: 0.026,
    automatic: true,
    recoilKick: 0.065,
    recoilPitch: 0.016,
    range: 10,
    maxRange: 18,
    minDamageFactor: 0.42,
    tracerColor: 0xf97316,
    soundProfile: 'mg',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['blaster', 'shotgun', 'mg'];

export interface EnemySpec {
  type: EnemyArchetype;
  label: string;
  maxHp: number;
  speed: number;
  radius: number;
  height: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  scoreValue: number;
  ranged: boolean;
}

export const ENEMY_SPECS: Record<EnemyArchetype, EnemySpec> = {
  runner: {
    type: 'runner',
    label: 'Karton-Schütze',
    maxHp: 82,
    speed: 4.5,
    radius: 0.56,
    height: 1.78,
    damage: 9,
    attackRange: 21.0,
    attackCooldown: 1.55,
    scoreValue: 135,
    ranged: true,
  },
  origami: {
    type: 'origami',
    label: 'Origami-Flitzer',
    maxHp: 52,
    speed: 6.8,
    radius: 0.44,
    height: 1.48,
    damage: 10,
    attackRange: 1.7,
    attackCooldown: 0.72,
    scoreValue: 150,
    ranged: false,
  },
  brute: {
    type: 'brute',
    label: 'Paket-Brummer',
    maxHp: 195,
    speed: 2.85,
    radius: 0.78,
    height: 2.25,
    damage: 16,
    attackRange: 20.0,
    attackCooldown: 1.85,
    scoreValue: 260,
    ranged: true,
  },
};

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isWall?: boolean;
  enabled?: boolean;
}

export interface WeaponAmmoState {
  mag: number;
  reserve: number;
}

export interface MiniMapRoom {
  id: number;
  gx: number;
  gz: number;
  archetype: RoomArchetype;
  isSideRoom: boolean;
  connections: CardinalDir[];
  visited: boolean;
  cleared: boolean;
  isCurrent: boolean;
}

export interface MiniMapGate {
  gx: number;
  gz: number;
  dir: CardinalDir;
  isOpen: boolean;
}

export interface MiniMapSnapshot {
  rooms: MiniMapRoom[];
  gates: MiniMapGate[];
  playerGridX: number;
  playerGridZ: number;
  playerYaw: number;
  goalUnlocked: boolean;
}

export type DifficultyTierId = 'normal' | 'hard' | 'nightmare';

export type RiskModifierId =
  | 'tape_armor'
  | 'brittle_cover'
  | 'scarce_medkits'
  | 'sharp_aim'
  | 'overtime_shift';

export interface MissionChallengeConfig {
  tier: DifficultyTierId;
  modifiers: RiskModifierId[];
}

export interface BossHudState {
  active: boolean;
  name: string;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  phase: 1 | 2 | 3;
  phaseLabel: string;
}

export interface RunEarnings {
  drops: number;
  sectorBonuses: number;
  sideRoomBonuses: number;
  headshotBonuses: number;
  completionBonus: number;
  challengeBonus: number;
  challengeMultiplier: number;
  total: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  score: number;
  runCurrency: number;
  currencyToast: string;
  levelSeed: string;
  levelSize: LevelSize;
  difficultyTier: DifficultyTierId;
  activeModifiers: RiskModifierId[];
  currencyMultiplier: number;
  sectorIndex: number; // 1-based main sector display index
  totalSectors: number;
  sectorName: string;
  isSideRoom: boolean;
  objectiveText: string;
  enemiesRemaining: number;
  alertedEnemies: number;
  elapsedTime: number;
  waveBanner: string;
  boss: BossHudState | null;
  activeWeapon: WeaponId;
  unlockedSlots: WeaponId[];
  weaponSpecs: Record<WeaponId, WeaponSpec>;
  ammo: Record<WeaponId, WeaponAmmoState>;
  isReloading: boolean;
  reloadProgress: number;
  isCrouching: boolean;
  inCover: boolean;
  coverMode: 'none' | 'low' | 'high';
  isCoverPeeking: boolean;
  coverPrompt: string;
  adsAmount: number;
  crosshairSpread: number;
  hitMarker: 'none' | 'body' | 'head' | 'kill';
  damageFlash: number;
  noticeText: string;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  isPointerLocked: boolean;
  webglLost: boolean;
  miniMap: MiniMapSnapshot;
}

export interface GlobalSettings {
  sensitivity: number;
  muted: boolean;
}

export interface PersistedStats {
  bestScore: number;
  bestTimeSec: number | null;
  bestSector: number;
  sensitivity: number;
  muted: boolean;
}

export interface RunSummaryResult {
  victory: boolean;
  score: number;
  seed: string;
  size: LevelSize;
  challenge: MissionChallengeConfig;
  currencyMultiplier: number;
  sector: number;
  totalSectors: number;
  elapsedTime: number;
  kills: number;
  headshots: number;
  accuracy: number;
  earnings: RunEarnings;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnd: (result: RunSummaryResult) => void;
}

export interface LevelRoomDef {
  id: number;
  gx: number;
  gz: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  archetype: RoomArchetype;
  name: string;
  isSideRoom: boolean;
  mainStepIndex: number; // -1 for side rooms, 0 = start, 1..N = combat/finale sectors
  connections: CardinalDir[];
  nextMainDir?: CardinalDir;
}

export interface LevelGate {
  roomId: number; // main room whose clearance unlocks this gate
  mainStepIndex: number;
  gx: number;
  gz: number;
  dir: CardinalDir;
  centerX: number;
  centerZ: number;
  doorMesh: THREE.Mesh;
  statusMat: THREE.MeshBasicMaterial;
  collider: ColliderBox;
  closedY: number;
  openY: number;
  isOpen: boolean;
}

export interface DestructibleCrate {
  id: number;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  collider: ColliderBox;
  center: THREE.Vector3;
  size: THREE.Vector3;
  basePos: THREE.Vector3;
  baseHp: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  shakeTimer: number;
  damageStage: 0 | 1 | 2;
  bodyMat: THREE.MeshStandardMaterial;
  crackStage1: THREE.Group;
  crackStage2: THREE.Group;
}

export interface LevelEnemySpawn {
  roomId: number;
  type: EnemyArchetype;
  role: EnemyBehaviorRole;
  position: THREE.Vector3;
  facingYaw: number;
  patrolEnd?: THREE.Vector3;
  isBoss?: boolean;
}

export interface LevelPickupSpawn {
  kind: 'medkit' | 'ammo';
  position: THREE.Vector3;
  isMainPathMedkit?: boolean;
}

export interface ProceduralLevelResult {
  seed: string;
  size: LevelSize;
  cellSize: number;
  group: THREE.Group;
  colliders: ColliderBox[];
  shootableMeshes: THREE.Object3D[];
  destructibleCrates: DestructibleCrate[];
  rooms: LevelRoomDef[];
  mainCombatRoomIds: number[]; // Ordered combat sectors (excluding start, ending with finale)
  gates: LevelGate[];
  enemySpawns: LevelEnemySpawn[];
  pickupSpawns: LevelPickupSpawn[];
  playerStart: THREE.Vector3;
  playerStartYaw: number;
  goalPosition: THREE.Vector3;
  goalRingMesh: THREE.Mesh;
  goalPadMat: THREE.MeshBasicMaterial;
  menuCameraPath: THREE.Vector3[];
  worldBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  dispose: () => void;
}
