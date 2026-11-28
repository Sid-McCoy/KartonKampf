import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildProceduralCardboardLevel,
  CELL_SIZE,
  generateRandomSeed,
} from './levelGenerator';
import {
  createCoinPickupModel,
  createEnemyModel,
  createPaperBombModel,
  createPickupModel,
  EnemyModelRig,
} from './models';
import {
  ComputedChallengeProfile,
  computeChallengeProfile,
  DEFAULT_CHALLENGE_CONFIG,
} from './difficulty';
import { SoundEngine } from './sound';
import { CardboardMaterialLibrary, createCardboardMaterialLibrary } from './textures';
import {
  BossHudState,
  CardinalDir,
  ColliderBox,
  DestructibleCrate,
  ENEMY_SPECS,
  EnemyAiState,
  EnemyArchetype,
  EnemyBehaviorRole,
  EngineCallbacks,
  GamePhase,
  HudSnapshot,
  isFinaleArchetype,
  isStartArchetype,
  LevelEnemySpawn,
  LevelGate,
  LevelPickupSpawn,
  LevelRoomDef,
  LevelSize,
  MiniMapSnapshot,
  MissionChallengeConfig,
  ProceduralLevelResult,
  RunEarnings,
  SoundProfile,
  WEAPON_ORDER,
  WeaponAmmoState,
  WeaponId,
  WeaponSpec,
} from './types';
import { AssembledWeapon, assembleModularWeapon } from './weaponAssembler';
import {
  computeDistanceDamageFactor,
  computeLoadoutSpecs,
  DEFAULT_LOADOUT,
  WeaponLoadout,
} from './weaponCatalog';

// Reusable scratch math objects (Zero-GC in animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _losA = new THREE.Vector3();
const _losB = new THREE.Vector3();
const _losDir = new THREE.Vector3();
const _segVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _up = new THREE.Vector3(0, 1, 0);

// Per-weapon gunshot hearing radii (meters, clear air; damped by walls/crates)
const GUNSHOT_HEAR_RADIUS: Record<SoundProfile, number> = {
  silenced: 7.0,
  blaster: 16.5,
  mg: 21.0,
  shotgun: 24.0,
  sniper: 26.0,
};

// Q / E Tactical Cover Leaning parameters
const LEAN_MAX_OFFSET = 0.62; // lateral head/camera peek distance in meters
const LEAN_MAX_ROLL = 0.21; // ~12° tactile camera roll tilt
const LEAN_DROP_Y = 0.08; // slight natural eye dip when leaning sideways

// F-Key Snap-to-Cover & Auto-Peek Cover-Shooter parameters
const COVER_TARGET_RANGE = 12.0; // generous cover-to-cover aim distance
const COVER_PROXIMITY_RANGE = 2.6; // fallback distance when pressing F near cover
const COVER_STAND_OFFSET = 0.62; // PLAYER_RADIUS (0.48) + 0.14m breathing clearance
const COVER_LOW_MAX_Y = 1.72; // colliders <= 1.72m allow over-the-top peeking
const COVER_PEEK_FIRE_THRESHOLD = 0.8; // high peek threshold + clearance ray prevents self-cover shots

interface CoverAnchor {
  collider: ColliderBox;
  anchorPos: THREE.Vector3;
  normalX: number; // outward unit normal facing player
  normalZ: number;
  tangentX: number; // lateral face tangent (-normalZ, normalX)
  tangentZ: number;
  faceMidX: number;
  faceMidZ: number;
  halfWidth: number;
  minT: number;
  maxT: number;
  currentT: number;
  isLowCover: boolean;
  openLeftCorner: boolean;
  openRightCorner: boolean;
  peekSide: -1 | 1;
  coverTopY: number;
}

type EnemySquadRole = 'suppress' | 'advance' | 'cover_fire';

interface ActiveEnemy {
  id: number;
  roomId: number;
  type: EnemyArchetype;
  role: EnemyBehaviorRole;
  squadRole: EnemySquadRole;
  isBoss: boolean;
  aiState: EnemyAiState;
  rig: EnemyModelRig;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  bossPhase: 1 | 2 | 3;
  bossReinforcementsSpawned: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  homePos: THREE.Vector3;
  patrolTarget: THREE.Vector3 | null;
  patrolGoingToEnd: boolean;
  patrolPauseTimer: number;
  lastKnownPlayerPos: THREE.Vector3;
  losLostTimer: number;
  coverTimer: number;
  coverPos: THREE.Vector3 | null;
  peekPos: THREE.Vector3 | null;
  coverKey: string | null;
  peekSign: number;
  stateTimer: number;
  coverEvalTimer: number;
  repositionCooldown: number;
  reloadRushTimer: number;
  recentDamage: number;
  crouchFactor: number;
  peekLean: number;
  throwAnimTimer: number;
  burstRemaining: number;
  burstCooldown: number;
  scanPhase: number;
  baseYaw: number;
  yaw: number;
  walkCycle: number;
  attackTimer: number;
  hitFlashTimer: number;
  strafeSign: number;
  strafePhase: number;
  awareness: number;
  alertFlashTimer: number;
  suspicionHoldTimer: number;
  suspicionSoundPlayed: boolean;
  isAssignedFlanker: boolean;
  gunfireNotifyCd: number;
}

interface EnemyProjectile {
  kind: 'paperball' | 'dart';
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
}

interface PaperBomb {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  fuse: number;
  bounces: number;
  damage: number;
  radius: number;
}

interface TracerEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ParticleScrap {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface LevelPickup {
  kind: 'medkit' | 'ammo';
  mesh: THREE.Group;
  position: THREE.Vector3;
  bobPhase: number;
}

interface CoinPickup {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  value: number;
  bobPhase: number;
  age: number;
  settled: boolean;
}

const PLAYER_RADIUS = 0.48;
const PLAYER_EYE_HEIGHT = 1.65;
const PLAYER_CROUCH_EYE_HEIGHT = 1.02;
const PLAYER_HEIGHT = 1.85;
const PLAYER_CROUCH_HEIGHT = 1.2;
const GRAVITY = 24;
const JUMP_SPEED = 8.8;
const WALK_SPEED = 7.2;
const SPRINT_SPEED = 10.2;
const CROUCH_SPEED = 4.1;
const BASE_FOV = 74;

export class CardboardFpsEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunKey: THREE.DirectionalLight;
  private pmremTex: THREE.Texture | null = null;
  private isSoftwareGl: boolean;
  private materials: CardboardMaterialLibrary;
  private sound = new SoundEngine();

  // Procedural branching level structure
  private currentLevel: ProceduralLevelResult | null = null;
  private levelSeed = generateRandomSeed();
  private levelSize: LevelSize = 'medium';
  private challengeProfile: ComputedChallengeProfile = computeChallengeProfile(DEFAULT_CHALLENGE_CONFIG);
  private cellSize = CELL_SIZE;
  private colliders: ColliderBox[] = [];
  private shootableEnvMeshes: THREE.Object3D[] = [];
  private destructibleCrates: DestructibleCrate[] = [];
  private rooms: LevelRoomDef[] = [];
  private mainCombatRoomIds: number[] = [];
  private gates: LevelGate[] = [];
  private levelEnemySpawns: LevelEnemySpawn[] = [];
  private levelPickupSpawns: LevelPickupSpawn[] = [];
  private playerStart = new THREE.Vector3(0, 0, 2.8);
  private playerStartYaw = 0;
  private goalPosition = new THREE.Vector3(0, 0, -80);
  private goalRingMesh!: THREE.Mesh;
  private goalPadMat!: THREE.MeshBasicMaterial;
  private menuCameraPath: THREE.Vector3[] = [];
  private worldBounds = { minX: -20, maxX: 20, minZ: -100, maxZ: 20 };

  private weaponPivot = new THREE.Group();
  private weaponLoadout: WeaponLoadout = DEFAULT_LOADOUT;
  private weaponSpecs: Record<WeaponId, WeaponSpec> = computeLoadoutSpecs(DEFAULT_LOADOUT);
  private weaponModels!: Record<WeaponId, AssembledWeapon>;
  private unlockedSlots: WeaponId[] = ['blaster'];
  private activeWeapon: WeaponId = 'blaster';
  private ammo: Record<WeaponId, WeaponAmmoState> = {
    blaster: { mag: 18, reserve: 54 },
    shotgun: { mag: 6, reserve: 18 },
    mg: { mag: 40, reserve: 80 },
  };
  private emergencyAmmoTimer = 0;
  private weaponSpinVelocity = 0;
  private suspended = false;

  // Player state
  private phase: GamePhase = 'menu';
  private playerPos = new THREE.Vector3(0, 0, 7.2);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private crouchToggled = false;
  private isCrouching = false;
  private crouchAmount = 0;
  private leanAmount = 0; // -1 = left (Q), 0 = center, +1 = right (E)
  private leanOffsetWorld = new THREE.Vector3();
  private activeCover: CoverAnchor | null = null;
  private hoveredCover: CoverAnchor | null = null;
  private coverTransitioning = false;
  private coverTransitionTimer = 0;
  private coverDashFovKick = 0;
  private coverPeekAmount = 0; // 0 = tucked behind cover, 1 = popped out to aim/shoot
  private coverStanceAmount = 0; // 0 = free movement, 1 = settled into cover stance
  private coverPeekRoll = 0;
  private coverFireHoldTimer = 0;
  private pendingCoverShotTimer = 0;
  private coverBackExitTimer = 0;
  private coverPromptText = '';
  private coverMarkerGroup!: THREE.Group;
  private coverMarkerBadge!: THREE.Sprite;
  private coverMarkerBadgeTex: THREE.Texture | null = null;
  private coverMarkerMats: THREE.Material[] = [];
  private aimDownSights = false;
  private adsAmount = 0;
  private currentFov = BASE_FOV;
  private hp = 100;
  private maxHp = 100;
  private sensitivity = 0.0022;

  // Input state
  private keys: Record<string, boolean> = {};
  private mouseDown = false;
  private isPointerLocked = false;
  private dragLookActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Weapon kinematics & combat state
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1;
  private recoilZ = 0;
  private recoilPitch = 0;
  private switchOffset = 0;
  private muzzleFlashTimer = 0;
  private bobTimer = 0;
  private footstepNoiseTimer = 0;
  private crosshairSpread = 0;
  private hitMarker: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private cameraShake = 0;
  private noticeText = '';
  private noticeTimer = 0;

  // Procedural campaign progression & stats
  private score = 0;
  private runEarnings: RunEarnings = {
    drops: 0,
    sectorBonuses: 0,
    sideRoomBonuses: 0,
    headshotBonuses: 0,
    completionBonus: 0,
    challengeBonus: 0,
    challengeMultiplier: 1.0,
    total: 0,
  };
  private currencyToast = '';
  private currencyToastTimer = 0;
  private currentRoomId = 0;
  private highestMainStep = 1;
  private visitedRooms = new Set<number>([0]);
  private clearedRooms = new Set<number>();
  private reachableRoomIds = new Set<number>([0]);
  private goalUnlocked = false;
  private elapsedTime = 0;
  private waveBanner = '';
  private waveBannerTimer = 0;
  private kills = 0;
  private headshots = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private nextEnemyId = 1;

  // Dynamic entities & pools
  private enemies: ActiveEnemy[] = [];
  private enemyHitMeshes: THREE.Mesh[] = [];
  private activeEnvMeshes: THREE.Object3D[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private paperBombs: PaperBomb[] = [];
  private tracers: TracerEffect[] = [];
  private particles: ParticleScrap[] = [];
  private pickups: LevelPickup[] = [];
  private coins: CoinPickup[] = [];
  private raycaster = new THREE.Raycaster();

  // Per-room tactical squad coordinator state
  private roomGrenadeCooldown = new Map<number, number>();
  private playerCampAnchor = new THREE.Vector3();
  private playerCampTimer = 0;
  private wasPlayerReloading = false;

  // Shared temporary geometries
  private tracerGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 5);
  private paperBallGeo = new THREE.DodecahedronGeometry(0.22, 0);
  private enemyDartGeo = new THREE.BoxGeometry(0.075, 0.075, 0.42);
  private scrapGeo = new THREE.BoxGeometry(0.14, 0.03, 0.12);

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private webglLost = false;
  private lastTime = performance.now();
  private menuCamTime = 0;
  private hudSyncTimer = 0;
  private hudDirty = true;

  // Bound event listeners
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onWindowBlurBound: () => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Scene, warm workshop haze & PMREM reflections
    this.scene = new THREE.Scene();
    const bgHex = 0xe3d5be;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, 0.0115);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremTex;
    pmremGenerator.dispose();

    // Camera & First-Person Weapon Pivot
    this.camera = new THREE.PerspectiveCamera(74, width / height, 0.04, 160);
    this.scene.add(this.camera);
    this.weaponPivot.position.set(0.24, -0.22, -0.34);
    this.camera.add(this.weaponPivot);

    // Balanced 3-Point Warm Workshop Lighting (sunKey follows player along linear Z!)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x7c5432, 0.94);
    hemiLight.position.set(0, 20, 0);
    this.scene.add(hemiLight);

    this.sunKey = new THREE.DirectionalLight(0xfff0d4, 1.85);
    this.sunKey.position.set(12, 22, 6);
    this.sunKey.castShadow = true;
    this.sunKey.shadow.mapSize.width = 2048;
    this.sunKey.shadow.mapSize.height = 2048;
    this.sunKey.shadow.camera.near = 2;
    this.sunKey.shadow.camera.far = 72;
    const d = 28;
    this.sunKey.shadow.camera.left = -d;
    this.sunKey.shadow.camera.right = d;
    this.sunKey.shadow.camera.top = d;
    this.sunKey.shadow.camera.bottom = -d;
    this.sunKey.shadow.bias = -0.0005;
    this.sunKey.shadow.normalBias = 0.02;
    this.scene.add(this.sunKey);
    this.scene.add(this.sunKey.target);

    const warmFill = new THREE.DirectionalLight(0xffdfb0, 0.54);
    warmFill.position.set(-16, 12, 14);
    this.scene.add(warmFill);

    // Procedural Cardboard Materials, Branching Level & Custom Weapon Viewmodels
    this.materials = createCardboardMaterialLibrary(this.renderer);
    this.loadProceduralLevel(this.levelSeed, this.levelSize);

    this.weaponModels = {
      blaster: assembleModularWeapon(this.weaponLoadout.blaster, this.materials),
      shotgun: assembleModularWeapon(this.weaponLoadout.shotgun, this.materials),
      mg: assembleModularWeapon(this.weaponLoadout.mg, this.materials),
    };
    WEAPON_ORDER.forEach((id) => {
      this.weaponModels[id].root.visible = id === this.activeWeapon;
      this.weaponPivot.add(this.weaponModels[id].root);
    });
    this.weaponPivot.visible = false;

    // DIY Kraft-Tape 3D Cover Target Marker (shown when aiming at valid cover)
    this.coverMarkerGroup = this.createCoverMarker();
    this.coverMarkerGroup.visible = false;
    this.scene.add(this.coverMarkerGroup);

    // Pre-allocate pooled cardboard particle scraps
    const scrapPalette = [
      this.materials.cardboardBase,
      this.materials.cardboardLight,
      this.materials.packingTapeYellow,
      this.materials.paperWhite,
      this.materials.markerRed,
    ];
    for (let i = 0; i < 72; i++) {
      const mesh = new THREE.Mesh(this.scrapGeo, scrapPalette[i % scrapPalette.length]);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(),
        rotSpeed: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        active: false,
      });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onResizeBound = this.handleResize.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onContextMenuBound = this.handleContextMenu.bind(this);
    this.onWindowBlurBound = this.handleWindowBlur.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.webglLost = true;
      this.emitHud();
    };
    this.onContextRestoredBound = () => {
      this.webglLost = false;
      this.emitHud();
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    window.addEventListener('wheel', this.onWheelBound, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.emitHud();
    this.lastTime = performance.now();
    this.tick();
  }

  // ==================== Public Control API ====================

  public configureLevel(seed: string, size: LevelSize): void {
    const cleanSeed = seed.trim().toUpperCase() || generateRandomSeed();
    if (this.currentLevel && this.levelSeed === cleanSeed && this.levelSize === size) {
      return;
    }
    this.clearDynamicEntities();
    this.loadProceduralLevel(cleanSeed, size);
    this.menuCamTime = 0;
    this.hudDirty = true;
    this.emitHud();
  }

  public setChallengeConfig(config: MissionChallengeConfig): void {
    this.challengeProfile = computeChallengeProfile(config);
    this.hudDirty = true;
    this.emitHud();
  }

  public startNewGame(seed?: string, size?: LevelSize, challenge?: MissionChallengeConfig): void {
    this.sound.unlock();
    if (challenge) {
      this.challengeProfile = computeChallengeProfile(challenge);
    }
    const targetSeed = (seed ?? this.levelSeed).trim().toUpperCase() || generateRandomSeed();
    const targetSize = size ?? this.levelSize;
    if (!this.currentLevel || targetSeed !== this.levelSeed || targetSize !== this.levelSize) {
      this.clearDynamicEntities();
      this.loadProceduralLevel(targetSeed, targetSize);
    } else {
      this.clearDynamicEntities();
      this.resetGatesAndGoal();
    }
    this.resetDestructibleCrates();

    this.hp = this.maxHp;
    this.score = 0;
    this.runEarnings = {
      drops: 0,
      sectorBonuses: 0,
      sideRoomBonuses: 0,
      headshotBonuses: 0,
      completionBonus: 0,
      challengeBonus: 0,
      challengeMultiplier: this.challengeProfile.currencyMultiplier,
      total: 0,
    };
    this.currencyToast = '';
    this.currencyToastTimer = 0;
    this.emergencyAmmoTimer = 0;
    this.currentRoomId = 0;
    this.highestMainStep = 1;
    this.visitedRooms.clear();
    this.visitedRooms.add(0);
    this.clearedRooms.clear();
    this.clearedRooms.add(0);
    this.goalUnlocked = false;
    this.elapsedTime = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;

    this.playerPos.copy(this.playerStart);
    this.playerVel.set(0, 0, 0);
    this.footstepNoiseTimer = 0;
    this.yaw = this.playerStartYaw;
    this.pitch = 0;
    this.grounded = true;
    this.crouchToggled = false;
    this.isCrouching = false;
    this.crouchAmount = 0;
    this.leanAmount = 0;
    this.leanOffsetWorld.set(0, 0, 0);
    this.resetCoverState();
    this.aimDownSights = false;
    this.adsAmount = 0;
    this.setCameraFov(BASE_FOV);

    this.activeWeapon = this.unlockedSlots[0] ?? 'blaster';
    this.ammo = {
      blaster: {
        mag: this.weaponSpecs.blaster.magSize,
        reserve: this.weaponSpecs.blaster.startReserve,
      },
      shotgun: {
        mag: this.weaponSpecs.shotgun.magSize,
        reserve: this.weaponSpecs.shotgun.startReserve,
      },
      mg: {
        mag: this.weaponSpecs.mg.magSize,
        reserve: this.weaponSpecs.mg.startReserve,
      },
    };
    this.syncWeaponVisibility();
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.damageFlash = 0;
    this.hitMarker = 'none';
    this.noticeText = '';
    this.weaponPivot.visible = true;

    this.roomGrenadeCooldown.clear();
    this.playerCampAnchor.copy(this.playerStart);
    this.playerCampTimer = 0;
    this.wasPlayerReloading = false;
    this.sound.stopCombatMusic(true);

    // Populate all procedural room encounters & supply caches
    this.populateProceduralLevelEntities();
    this.computeReachableRoomIds();

    const firstMainRoom = this.rooms.find((r) => r.mainStepIndex === 1);
    this.phase = 'playing';
    this.sound.updateCombatMusic(0.016, 'combat');
    this.showBanner(`Sektor 1 · ${firstMainRoom?.name ?? 'Start'}`, 2.6);
    this.requestPointerLock();
    this.emitHud();
  }

  public setUnlockedSlots(slots: WeaponId[]): void {
    const clean = WEAPON_ORDER.filter((id) => id === 'blaster' || slots.includes(id));
    this.unlockedSlots = clean.length > 0 ? clean : ['blaster'];
    if (!this.unlockedSlots.includes(this.activeWeapon)) {
      this.activeWeapon = this.unlockedSlots[0];
      this.syncWeaponVisibility();
    }
    this.hudDirty = true;
    this.emitHud();
  }

  /** Harvests and zeroes uncredited mid-run earnings (e.g. when returning to menu from pause) */
  public harvestPendingEarnings(): RunEarnings {
    const snapshot: RunEarnings = { ...this.runEarnings };
    this.runEarnings = {
      drops: 0,
      sectorBonuses: 0,
      sideRoomBonuses: 0,
      headshotBonuses: 0,
      completionBonus: 0,
      challengeBonus: 0,
      challengeMultiplier: this.challengeProfile.currencyMultiplier,
      total: 0,
    };
    return snapshot;
  }

  public setLoadout(loadout: WeaponLoadout): void {
    this.weaponLoadout = {
      blaster: { ...loadout.blaster },
      shotgun: { ...loadout.shotgun },
      mg: { ...loadout.mg },
    };
    this.weaponSpecs = computeLoadoutSpecs(this.weaponLoadout);

    WEAPON_ORDER.forEach((id) => {
      const prev = this.weaponModels[id];
      if (prev) {
        this.weaponPivot.remove(prev.root);
        prev.dispose();
      }
      const nextModel = assembleModularWeapon(this.weaponLoadout[id], this.materials);
      nextModel.root.visible = id === this.activeWeapon;
      this.weaponModels[id] = nextModel;
      this.weaponPivot.add(nextModel.root);

      const spec = this.weaponSpecs[id];
      this.ammo[id] = {
        mag: spec.magSize,
        reserve: spec.startReserve,
      };
    });

    this.hudDirty = true;
    this.emitHud();
  }

  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (!suspended) {
      this.lastTime = performance.now();
    }
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.phase = 'playing';
    this.weaponPivot.visible = true;
    this.requestPointerLock();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.mouseDown = false;
    this.aimDownSights = false;
    this.pendingCoverShotTimer = 0;
    if (this.coverMarkerGroup) {
      this.coverMarkerGroup.visible = false;
    }
    this.keys = {};
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public returnToMenu(): void {
    this.clearDynamicEntities();
    this.resetGatesAndGoal();
    this.phase = 'menu';
    this.mouseDown = false;
    this.aimDownSights = false;
    this.adsAmount = 0;
    this.crouchToggled = false;
    this.isCrouching = false;
    this.crouchAmount = 0;
    this.leanAmount = 0;
    this.leanOffsetWorld.set(0, 0, 0);
    this.resetCoverState();
    this.setCameraFov(BASE_FOV);
    this.keys = {};
    this.roomGrenadeCooldown.clear();
    this.playerCampTimer = 0;
    this.wasPlayerReloading = false;
    this.sound.stopCombatMusic(false);
    this.weaponPivot.visible = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public setSensitivity(multiplier: number): void {
    this.sensitivity = 0.0022 * THREE.MathUtils.clamp(multiplier, 0.35, 2.5);
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public requestPointerLock(): void {
    try {
      const el = this.renderer.domElement;
      if (el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Fallback drag-look works if browser blocks pointer lock
    }
  }

  // ==================== Procedural Level Setup, Gates & Room Progression ====================

  private loadProceduralLevel(seed: string, size: LevelSize): void {
    if (this.currentLevel) {
      this.scene.remove(this.currentLevel.group);
      this.currentLevel.dispose();
      this.currentLevel = null;
    }

    const level = buildProceduralCardboardLevel(this.materials, seed, size);
    this.currentLevel = level;
    this.levelSeed = level.seed;
    this.levelSize = level.size;
    this.cellSize = level.cellSize;

    this.scene.add(level.group);
    this.colliders = level.colliders;
    this.shootableEnvMeshes = level.shootableMeshes;
    this.destructibleCrates = level.destructibleCrates;
    this.refreshActiveEnvMeshes();
    this.rooms = level.rooms;
    this.mainCombatRoomIds = level.mainCombatRoomIds;
    this.gates = level.gates;
    this.levelEnemySpawns = level.enemySpawns;
    this.levelPickupSpawns = level.pickupSpawns;
    this.playerStart.copy(level.playerStart);
    this.playerStartYaw = level.playerStartYaw;
    this.goalPosition.copy(level.goalPosition);
    this.goalRingMesh = level.goalRingMesh;
    this.goalPadMat = level.goalPadMat;
    this.menuCameraPath = level.menuCameraPath;
    this.worldBounds = level.worldBounds;

    this.currentRoomId = 0;
    this.highestMainStep = 1;
    this.visitedRooms.clear();
    this.visitedRooms.add(0);
    this.clearedRooms.clear();
    this.clearedRooms.add(0);
    this.goalUnlocked = false;
    this.computeReachableRoomIds();
  }

  private refreshActiveEnvMeshes(): void {
    this.activeEnvMeshes = this.shootableEnvMeshes.filter(
      (m) => !m.userData.isOpenGate && !m.userData.isDestroyedCover
    );
  }

  private resetDestructibleCrates(): void {
    const hpMul = this.challengeProfile.coverHpMul;
    for (const crate of this.destructibleCrates) {
      const scaledMax = Math.max(45, Math.round(crate.baseHp * hpMul));
      crate.maxHp = scaledMax;
      crate.hp = scaledMax;
      crate.destroyed = false;
      crate.shakeTimer = 0;
      crate.damageStage = 0;
      crate.collider.enabled = true;
      crate.bodyMesh.userData.isDestroyedCover = false;
      crate.group.visible = true;
      crate.group.position.copy(crate.basePos);
      crate.group.rotation.set(0, 0, 0);
      crate.group.scale.set(1, 1, 1);
      crate.bodyMat.color.setHex(0xffffff);
      crate.crackStage1.visible = false;
      crate.crackStage2.visible = false;
    }
    this.refreshActiveEnvMeshes();
  }

  private resetGatesAndGoal(): void {
    for (const gate of this.gates) {
      gate.isOpen = false;
      gate.collider.enabled = true;
      gate.doorMesh.position.y = gate.closedY;
      gate.doorMesh.userData.isOpenGate = false;
      gate.statusMat.color.setHex(0xef4444);
    }
    this.goalUnlocked = false;
    if (this.goalPadMat) {
      this.goalPadMat.color.setHex(0xd97706);
    }
    this.refreshActiveEnvMeshes();
    this.computeReachableRoomIds();
  }

  private spawnActiveEnemy(spawn: LevelEnemySpawn, alertImmediately = false): ActiveEnemy {
    const spec = ENEMY_SPECS[spawn.type];
    const isBoss = Boolean(spawn.isBoss);
    const id = this.nextEnemyId++;
    const rig = createEnemyModel(spawn.type, id, this.materials, isBoss);
    const pos = spawn.position.clone();
    rig.root.position.copy(pos);
    rig.root.rotation.y = spawn.facingYaw;
    rig.alertMarker.visible = false;
    this.scene.add(rig.root);

    const hpMul = this.challengeProfile.enemyHpMul;
    const maxHp = isBoss
      ? Math.round(spec.maxHp * 2.35 * hpMul)
      : Math.round(spec.maxHp * hpMul);
    const maxArmor = isBoss ? Math.round(180 * hpMul) : 0;

    const initialState: EnemyAiState =
      spawn.role === 'patrol'
        ? 'patrol'
        : spawn.role === 'ambush'
        ? 'ambush'
        : 'guard';
    const defaultSquadRole: EnemySquadRole =
      spawn.type === 'brute'
        ? 'suppress'
        : spawn.type === 'origami'
        ? 'advance'
        : 'cover_fire';

    const enemy: ActiveEnemy = {
      id,
      roomId: spawn.roomId,
      type: spawn.type,
      role: spawn.role,
      squadRole: defaultSquadRole,
      isBoss,
      aiState: initialState,
      rig,
      hp: maxHp,
      maxHp,
      armor: maxArmor,
      maxArmor,
      bossPhase: 1,
      bossReinforcementsSpawned: false,
      position: pos,
      velocity: new THREE.Vector3(),
      homePos: pos.clone(),
      patrolTarget: spawn.patrolEnd ? spawn.patrolEnd.clone() : null,
      patrolGoingToEnd: true,
      patrolPauseTimer: 0.4 + Math.random() * 0.6,
      lastKnownPlayerPos: alertImmediately ? this.playerPos.clone() : pos.clone(),
      losLostTimer: 0,
      coverTimer: 0,
      coverPos: null,
      peekPos: null,
      coverKey: null,
      peekSign: Math.random() > 0.5 ? 1 : -1,
      stateTimer: 0,
      coverEvalTimer: 0.2 + Math.random() * 0.5,
      repositionCooldown: 0,
      reloadRushTimer: 0,
      recentDamage: 0,
      crouchFactor: 0,
      peekLean: 0,
      throwAnimTimer: 0,
      burstRemaining: 0,
      burstCooldown: 0,
      scanPhase: Math.random() * Math.PI * 2,
      baseYaw: spawn.facingYaw,
      yaw: spawn.facingYaw,
      walkCycle: Math.random() * Math.PI * 2,
      attackTimer: 0.45 + Math.random() * 0.4,
      hitFlashTimer: 0,
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      strafePhase: Math.random() * Math.PI * 2,
      awareness: alertImmediately ? 1 : 0,
      alertFlashTimer: alertImmediately ? 1.4 : 0,
      suspicionHoldTimer: 0,
      suspicionSoundPlayed: alertImmediately,
      isAssignedFlanker: false,
      gunfireNotifyCd: 0,
    };

    this.enemies.push(enemy);
    if (alertImmediately) {
      this.assignInitialCombatState(enemy);
    }
    return enemy;
  }

  private findFreeSpotInRoom(room: LevelRoomDef, radius: number, minPlayerDist = 0): THREE.Vector3 | null {
    const pad = 1.65;
    const minX = room.minX + pad;
    const maxX = room.maxX - pad;
    const minZ = room.minZ + pad;
    const maxZ = room.maxZ - pad;
    for (let attempt = 0; attempt < 28; attempt++) {
      const x = minX + Math.random() * Math.max(0.5, maxX - minX);
      const z = minZ + Math.random() * Math.max(0.5, maxZ - minZ);
      if (minPlayerDist > 0 && Math.hypot(x - this.playerPos.x, z - this.playerPos.z) < minPlayerDist) {
        continue;
      }
      if (this.collidesXZ(x, z, radius + 0.25)) continue;
      if (this.enemies.some((e) => Math.hypot(e.position.x - x, e.position.z - z) < 1.85)) continue;
      return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  private populateProceduralLevelEntities(): void {
    for (const spawn of this.levelEnemySpawns) {
      this.spawnActiveEnemy(spawn, false);
    }

    // Risk modifier 'overtime_shift': add extra enemies to every main combat sector
    const extraCount = this.challengeProfile.extraSectorEnemies;
    if (extraCount > 0) {
      for (const room of this.rooms) {
        if (isStartArchetype(room.archetype) || room.isSideRoom) continue;
        for (let k = 0; k < extraCount; k++) {
          const type: EnemyArchetype =
            k === 0
              ? 'origami'
              : room.mainStepIndex >= 3
              ? 'brute'
              : 'runner';
          const spec = ENEMY_SPECS[type];
          const spot = this.findFreeSpotInRoom(room, spec.radius);
          if (!spot) continue;
          this.spawnActiveEnemy(
            {
              roomId: room.id,
              type,
              role: type === 'origami' ? 'flank' : type === 'brute' ? 'suppress' : 'guard',
              position: spot,
              facingYaw: Math.random() * Math.PI * 2,
            },
            false
          );
        }
      }
    }

    this.rebuildEnemyHitMeshCache();

    for (const pk of this.levelPickupSpawns) {
      if (pk.isMainPathMedkit && this.challengeProfile.skipMainPathMedkits) {
        continue;
      }
      this.spawnPickupAt(pk.kind, pk.position.x, pk.position.z);
    }
  }

  private findRoomAtPosition(x: number, z: number): LevelRoomDef | null {
    // Prefer exact interior room containment first
    for (const r of this.rooms) {
      if (x >= r.minX - 0.5 && x <= r.maxX + 0.5 && z >= r.minZ - 0.5 && z <= r.maxZ + 0.5) {
        return r;
      }
    }
    // Fallback to nearest cell center (when standing inside a bridge tunnel)
    let best: LevelRoomDef | null = null;
    let bestDistSq = Infinity;
    for (const r of this.rooms) {
      const dx = x - r.centerX;
      const dz = z - r.centerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = r;
      }
    }
    return best;
  }

  private computeReachableRoomIds(): void {
    const reachable = new Set<number>();
    const startId = this.currentRoomId;
    if (this.rooms.length === 0) {
      this.reachableRoomIds = reachable;
      return;
    }

    const byGrid = new Map<string, LevelRoomDef>();
    for (const r of this.rooms) {
      byGrid.set(`${r.gx},${r.gz}`, r);
    }

    const dirDelta: Record<CardinalDir, [number, number, CardinalDir]> = {
      N: [0, -1, 'S'],
      S: [0, 1, 'N'],
      E: [1, 0, 'W'],
      W: [-1, 0, 'E'],
    };

    const isEdgeLocked = (a: LevelRoomDef, dir: CardinalDir, b: LevelRoomDef, opp: CardinalDir): boolean => {
      for (const g of this.gates) {
        if (g.isOpen) continue;
        if ((g.gx === a.gx && g.gz === a.gz && g.dir === dir) || (g.gx === b.gx && g.gz === b.gz && g.dir === opp)) {
          return true;
        }
      }
      return false;
    };

    const queue: number[] = [startId];
    reachable.add(startId);
    while (queue.length > 0) {
      const id = queue.shift()!;
      const room = this.rooms[id];
      if (!room) continue;
      for (const dir of room.connections) {
        const [dx, dz, opp] = dirDelta[dir];
        const neighbor = byGrid.get(`${room.gx + dx},${room.gz + dz}`);
        if (!neighbor || reachable.has(neighbor.id)) continue;
        if (isEdgeLocked(room, dir, neighbor, opp)) continue;
        reachable.add(neighbor.id);
        queue.push(neighbor.id);
      }
    }
    this.reachableRoomIds = reachable;
  }

  private updateRoomsAndGates(dt: number): void {
    const detected = this.findRoomAtPosition(this.playerPos.x, this.playerPos.z);
    if (detected && detected.id !== this.currentRoomId) {
      this.currentRoomId = detected.id;
      const firstVisit = !this.visitedRooms.has(detected.id);
      this.visitedRooms.add(detected.id);
      this.computeReachableRoomIds();

      if (firstVisit && detected.mainStepIndex >= 1) {
        if (detected.mainStepIndex > this.highestMainStep) {
          this.highestMainStep = detected.mainStepIndex;
        }
        this.showBanner(`Sektor ${detected.mainStepIndex} · ${detected.name}`, 2.5);
      } else if (firstVisit && detected.isSideRoom) {
        this.showNotice(`Nebenraum entdeckt: ${detected.name}`);
      }
      this.hudDirty = true;
    }

    // Check if any combat room (main or side supply room) has been cleared
    for (const room of this.rooms) {
      if (isStartArchetype(room.archetype) || this.clearedRooms.has(room.id)) continue;
      const aliveInRoom = this.enemies.some((e) => e.roomId === room.id);
      if (aliveInRoom) continue;

      this.clearedRooms.add(room.id);

      if (room.isSideRoom) {
        this.score += 240;
        const sideReward = 85;
        this.addRunCurrency('sideRoomBonuses', sideReward, `+${sideReward} Papp-Taler · Nebenraum gesichert`);
        this.sound.playPickup();
        this.showNotice(`${room.name} gesichert! +240 Punkte · +${sideReward} Papp-Taler`);
        this.hudDirty = true;
        continue;
      }

      this.score += 250 + Math.max(0, room.mainStepIndex - 1) * 100;
      const sectorReward = Math.min(115, 55 + Math.max(0, room.mainStepIndex - 1) * 10);
      this.addRunCurrency(
        'sectorBonuses',
        sectorReward,
        `+${sectorReward} Papp-Taler · Sektor ${room.mainStepIndex} gesichert`
      );
      const gate = this.gates.find((g) => g.roomId === room.id);
      if (gate && !gate.isOpen) {
        gate.isOpen = true;
        gate.collider.enabled = false;
        gate.doorMesh.userData.isOpenGate = true;
        gate.statusMat.color.setHex(0x22c55e);
        this.refreshActiveEnvMeshes();
        this.computeReachableRoomIds();
        this.sound.playDoorOpen();
        this.showBanner(`Sektor ${room.mainStepIndex} gesichert · Schleuse öffnet!`, 2.8);
        this.showNotice(`Schleuse geöffnet — Folge den gelben Bodenpfeilen!`);
      } else if (isFinaleArchetype(room.archetype)) {
        this.goalUnlocked = true;
        this.goalPadMat.color.setHex(0x22c55e);
        this.sound.playWaveClear();
        const finaleLabel = room.name.split('&')[0].trim() || 'Chef-Werkbank';
        this.showBanner(`${finaleLabel} gesichert!`, 3.0);
        this.showNotice('Betritt die grüne Ziel-Plattform zum Abschluss!');
      }
      this.hudDirty = true;
    }

    // Animate sliding cardboard blast doors smoothly upward when unlocked
    for (const gate of this.gates) {
      const targetY = gate.isOpen ? gate.openY : gate.closedY;
      gate.doorMesh.position.y = THREE.MathUtils.damp(
        gate.doorMesh.position.y,
        targetY,
        4.2,
        dt
      );
    }

    // Animate extraction pad beacon ring & check mission completion
    if (this.goalRingMesh) {
      this.goalRingMesh.rotation.z += dt * (this.goalUnlocked ? 2.4 : 0.7);
      this.goalRingMesh.position.y =
        2.05 + Math.sin(this.elapsedTime * (this.goalUnlocked ? 4.2 : 1.8)) * 0.16;
    }

    if (this.goalUnlocked) {
      const dx = this.playerPos.x - this.goalPosition.x;
      const dz = this.playerPos.z - this.goalPosition.z;
      if (dx * dx + dz * dz < 2.4 * 2.4) {
        this.triggerRunEnd(true);
      }
    }
  }

  private showBanner(text: string, duration = 2.4): void {
    this.waveBanner = text;
    this.waveBannerTimer = duration;
    this.hudDirty = true;
  }

  // ==================== Event Handlers ====================

  private handleResize(): void {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private handlePointerLockChange(): void {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.isPointerLocked = locked;
    if (!locked && this.phase === 'playing') {
      this.phase = 'paused';
      this.mouseDown = false;
      this.aimDownSights = false;
      this.pendingCoverShotTimer = 0;
      if (this.coverMarkerGroup) {
        this.coverMarkerGroup.visible = false;
      }
      this.keys = {};
    }
    this.hudDirty = true;
    this.emitHud();
  }

  private handleContextMenu(e: MouseEvent): void {
    if (this.phase === 'playing' || e.target === this.renderer.domElement) {
      e.preventDefault();
    }
  }

  private handleWindowBlur(): void {
    this.mouseDown = false;
    this.aimDownSights = false;
    this.pendingCoverShotTimer = 0;
    this.dragLookActive = false;
    this.keys = {};
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.phase !== 'playing') return;

    // Prevent browser shortcuts (e.g. Ctrl+R reload, Ctrl+S save, Ctrl+A select) while crouching in-game
    if (
      e.code === 'ControlLeft' ||
      e.code === 'ControlRight' ||
      (e.ctrlKey &&
        (e.code === 'KeyR' ||
          e.code === 'KeyS' ||
          e.code === 'KeyA' ||
          e.code === 'KeyD' ||
          e.code === 'KeyW'))
    ) {
      e.preventDefault();
    }

    this.keys[e.code] = true;

    if (e.code === 'Space') {
      e.preventDefault();
      if (this.activeCover) {
        this.exitCover();
      }
      if (this.grounded) {
        this.playerVel.y = this.isCrouching ? JUMP_SPEED * 0.86 : JUMP_SPEED;
        this.grounded = false;
        this.sound.playJump();
      }
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.handleCoverKeyPress();
    } else if (e.code === 'Digit1') {
      this.switchWeapon('blaster');
    } else if (e.code === 'Digit2') {
      this.switchWeapon('shotgun');
    } else if (e.code === 'Digit3') {
      this.switchWeapon('mg');
    } else if (e.code === 'KeyC' && !e.repeat) {
      if (this.activeCover) {
        this.exitCover();
      }
      this.crouchToggled = !this.crouchToggled;
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyP') {
      this.pauseGame();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys[e.code] = false;
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.phase !== 'playing') return;

    // Smoothly slow look speed when aiming down sights for precise headshots
    const adsSensScale = THREE.MathUtils.lerp(1, 0.54, this.adsAmount);

    if (this.isPointerLocked) {
      const dx = THREE.MathUtils.clamp(e.movementX, -180, 180);
      const dy = THREE.MathUtils.clamp(e.movementY, -180, 180);
      this.yaw -= dx * this.sensitivity * adsSensScale;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - dy * this.sensitivity * adsSensScale,
        -1.42,
        1.42
      );
    } else if (this.dragLookActive) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * this.sensitivity * 1.4 * adsSensScale;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - dy * this.sensitivity * 1.4 * adsSensScale,
        -1.42,
        1.42
      );
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;

    this.sound.unlock();
    if (!this.isPointerLocked) {
      this.requestPointerLock();
      this.dragLookActive = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }

    if (e.button === 0) {
      this.mouseDown = true;
      if (this.activeCover) {
        if (
          !this.coverTransitioning &&
          this.coverPeekAmount >= COVER_PEEK_FIRE_THRESHOLD &&
          this.isClearOfActiveCover()
        ) {
          this.coverFireHoldTimer = 0.44;
          this.tryFireWeapon();
        } else {
          // Pop smoothly clear of cover rim/corner first, then fire automatically
          this.coverFireHoldTimer = 0.48;
          this.pendingCoverShotTimer = this.coverTransitioning ? 0.58 : 0.42;
          this.hudDirty = true;
        }
      } else {
        this.tryFireWeapon();
      }
    } else if (e.button === 2) {
      e.preventDefault();
      this.aimDownSights = true;
      this.hudDirty = true;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mouseDown = false;
      this.dragLookActive = false;
    } else if (e.button === 2) {
      this.aimDownSights = false;
      this.hudDirty = true;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.phase !== 'playing') return;
    if (this.unlockedSlots.length <= 1) return;
    const idx = this.unlockedSlots.indexOf(this.activeWeapon);
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx =
      (safeIdx + (e.deltaY > 0 ? 1 : -1) + this.unlockedSlots.length) %
      this.unlockedSlots.length;
    this.switchWeapon(this.unlockedSlots[nextIdx]);
  }

  // ==================== Weapons & Shooting ====================

  private switchWeapon(next: WeaponId): void {
    if (!this.unlockedSlots.includes(next)) {
      const slotNum = next === 'shotgun' ? 2 : 3;
      this.showNotice(`Waffenslot ${slotNum} noch gesperrt — in der Werkbank freischaltbar`);
      this.sound.playLockedClick();
      return;
    }
    if (next === this.activeWeapon) return;
    this.activeWeapon = next;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.switchOffset = -0.24;
    this.fireCooldown = 0.16;
    this.syncWeaponVisibility();
    this.hudDirty = true;
  }

  private syncWeaponVisibility(): void {
    WEAPON_ORDER.forEach((id) => {
      this.weaponModels[id].root.visible = id === this.activeWeapon;
      this.weaponModels[id].muzzleFlash.visible = false;
    });
  }

  private startReload(): void {
    if (this.isReloading) return;
    const spec = this.weaponSpecs[this.activeWeapon];
    const state = this.ammo[this.activeWeapon];
    if (state.mag >= spec.magSize) return;
    if (spec.maxReserve !== -1 && state.reserve <= 0) {
      this.showNotice('Keine Reserve-Munition! Suche Munitionskisten im Korridor.');
      this.sound.playEmptyClick();
      return;
    }

    this.isReloading = true;
    this.reloadDuration = spec.reloadTime;
    this.reloadTimer = spec.reloadTime;
    this.sound.playReload(false);
    this.hudDirty = true;
  }

  private finishReload(): void {
    const spec = this.weaponSpecs[this.activeWeapon];
    const state = this.ammo[this.activeWeapon];
    const needed = spec.magSize - state.mag;
    if (spec.maxReserve === -1) {
      state.mag = spec.magSize;
    } else {
      const taken = Math.min(needed, state.reserve);
      state.mag += taken;
      state.reserve -= taken;
    }
    this.isReloading = false;
    this.reloadTimer = 0;
    this.sound.playReload(true);
    this.hudDirty = true;
  }

  private tryFireWeapon(): void {
    if (this.fireCooldown > 0 || this.isReloading) return;

    const spec = this.weaponSpecs[this.activeWeapon];
    const state = this.ammo[this.activeWeapon];

    if (state.mag <= 0) {
      this.sound.playEmptyClick();
      this.startReload();
      return;
    }

    state.mag -= 1;
    this.fireCooldown = 1 / spec.fireRate;
    this.shotsFired += 1;

    const coverBrace = this.activeCover ? this.coverPeekAmount : 0;
    const recoilScale =
      (1 - this.adsAmount * 0.28) *
      (1 - this.crouchAmount * 0.18) *
      (1 - coverBrace * 0.24);
    this.recoilZ = Math.min(0.26, this.recoilZ + spec.recoilKick * recoilScale);
    this.recoilPitch = Math.min(0.28, this.recoilPitch + spec.recoilPitch * recoilScale);
    const spreadKick =
      (spec.pellets > 1 ? 0.85 : 0.35) *
      (1 - this.adsAmount * 0.5) *
      (1 - coverBrace * 0.28);
    this.crosshairSpread = Math.min(1, this.crosshairSpread + spreadKick);
    this.muzzleFlashTimer = 0.055;
    this.weaponSpinVelocity = 20;

    const activeModel = this.weaponModels[this.activeWeapon];
    activeModel.muzzleFlash.visible = true;
    activeModel.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    activeModel.muzzlePoint.getWorldPosition(_muzzleWorld);

    this.sound.playShoot(spec.soundProfile);

    // Alert nearby enemies via gunshot sound (silenced weapons have much smaller hearing radius!)
    this.notifyEnemiesOfGunshot(spec.soundProfile);

    let anyHit = false;
    let bestHitKind: 'none' | 'body' | 'head' | 'kill' = 'none';

    const targets: THREE.Object3D[] = [...this.enemyHitMeshes, ...this.activeEnvMeshes];

    // Aiming down sights + crouching + bracing weapon on cover tighten bullet spread significantly
    const effectiveSpread =
      spec.spread *
      THREE.MathUtils.lerp(1, 0.28, this.adsAmount) *
      THREE.MathUtils.lerp(1, 0.76, this.crouchAmount) *
      THREE.MathUtils.lerp(1, 0.68, coverBrace);

    for (let p = 0; p < spec.pellets; p++) {
      this.camera.getWorldDirection(_rayDir);
      const spreadX = (Math.random() - 0.5) * 2 * effectiveSpread;
      const spreadY = (Math.random() - 0.5) * 2 * effectiveSpread;
      _right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _vecA.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      _rayDir.addScaledVector(_right, spreadX).addScaledVector(_vecA, spreadY).normalize();

      this.raycaster.set(this.camera.position, _rayDir);
      this.raycaster.near = 0.05;
      this.raycaster.far = spec.maxRange;

      const hits = this.raycaster.intersectObjects(targets, false);
      let endPoint: THREE.Vector3;

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point;
        const falloffMul = computeDistanceDamageFactor(spec, hit.distance);
        const effectiveDamage = Math.max(1, spec.damage * falloffMul);
        const enemyId = hit.object.userData.enemyId as number | undefined;
        const crateId = hit.object.userData.destructibleCrateId as number | undefined;
        if (enemyId !== undefined) {
          anyHit = true;
          const hitZone = (hit.object.userData.hitZone as 'head' | 'body' | 'armor') ?? 'body';
          const outcome = this.damageEnemy(enemyId, effectiveDamage, hitZone, hit.point, _rayDir);
          if (outcome === 'kill') bestHitKind = 'kill';
          else if (outcome === 'head' && bestHitKind !== 'kill') bestHitKind = 'head';
          else if (outcome === 'body' && bestHitKind === 'none') bestHitKind = 'body';
        } else if (crateId !== undefined) {
          this.damageCrate(crateId, effectiveDamage, hit.point, hit.face?.normal ?? _up);
          this.notifyEnemiesOfNearMiss(this.camera.position, endPoint, true);
        } else {
          this.spawnScrapBurst(hit.point, hit.face?.normal ?? _up, 4, false);
          this.notifyEnemiesOfNearMiss(this.camera.position, endPoint, true);
        }
      } else {
        endPoint = _vecB
          .copy(this.camera.position)
          .addScaledVector(_rayDir, Math.min(spec.maxRange, 48));
        this.notifyEnemiesOfNearMiss(this.camera.position, endPoint, false);
      }

      this.spawnTracer(_muzzleWorld, endPoint, spec.tracerColor);
    }

    if (anyHit) {
      this.shotsHit += 1;
      this.hitMarker = bestHitKind;
      this.hitMarkerTimer = bestHitKind === 'kill' ? 0.24 : 0.16;
      if (bestHitKind !== 'kill') {
        this.sound.playHit(bestHitKind === 'head');
      }
    }

    if (state.mag === 0) {
      this.startReload();
    }

    this.hudDirty = true;
  }

  private damageEnemy(
    enemyId: number,
    baseDamage: number,
    hitZone: 'head' | 'body' | 'armor',
    hitPoint: THREE.Vector3,
    rayDir: THREE.Vector3
  ): 'body' | 'head' | 'kill' {
    const idx = this.enemies.findIndex((e) => e.id === enemyId);
    if (idx === -1) return 'body';

    const enemy = this.enemies[idx];
    const isHead = hitZone === 'head';
    let hpDmg = isHead ? baseDamage * 2.0 : baseDamage * this.challengeProfile.bodyDamageMul;

    // Multi-Phase Endboss Phase 1: Detachable Paketband-Panzerung absorbs heavy torso hits
    if (enemy.isBoss && enemy.armor > 0) {
      const armorDamage = isHead
        ? baseDamage * 1.1
        : hitZone === 'armor'
        ? baseDamage * 0.95
        : baseDamage * 0.8;
      enemy.armor = Math.max(0, enemy.armor - armorDamage);
      // While armor holds, body hits deal dampened HP damage; headshots pierce cleanly
      hpDmg = isHead ? baseDamage * 1.45 : baseDamage * 0.28 * this.challengeProfile.bodyDamageMul;
      if (!isHead) {
        this.sound.playArmorClink();
      }
      if (enemy.armor <= 0) {
        this.shatterBossArmor(enemy);
      }
    }

    enemy.hp -= hpDmg;
    enemy.hitFlashTimer = 0.12;

    // Taking damage immediately alerts the hit enemy (no room-wide telepathy)
    this.alertEnemy(enemy);
    enemy.recentDamage += hpDmg;

    // Check Boss Phase transitions (Phase 2 reinforcements at <=65% HP, Phase 3 rage at <=35% HP)
    if (enemy.isBoss && enemy.hp > 0) {
      const hpRatio = enemy.hp / enemy.maxHp;
      if (enemy.bossPhase === 1 && (hpRatio <= 0.65 || enemy.armor <= 0)) {
        this.triggerBossPhase2(enemy);
      }
      if (enemy.bossPhase < 3 && hpRatio <= 0.35) {
        this.triggerBossPhase3(enemy);
      }
    }

    // Reactive Tactics: Ranged enemies take cover or relocate immediately on headshots or heavy burst hits
    const spec = ENEMY_SPECS[enemy.type];
    if (
      spec.ranged &&
      enemy.hp > 0 &&
      enemy.repositionCooldown <= 0 &&
      (isHead || enemy.recentDamage >= enemy.maxHp * 0.28)
    ) {
      enemy.recentDamage = 0;
      enemy.repositionCooldown = 3.1;
      enemy.strafeSign *= -1;
      enemy.burstRemaining = 0;
      enemy.burstCooldown = 0;
      enemy.reloadRushTimer = 0;

      if (
        enemy.aiState === 'peek_fire' &&
        enemy.coverPos &&
        !this.hasLineOfSightFromPoint(enemy.coverPos.x, 1.04, enemy.coverPos.z)
      ) {
        // Duck immediately back behind current crate
        enemy.aiState = 'in_cover';
        enemy.stateTimer = 0.95 + Math.random() * 0.55;
      } else {
        const fresh = this.findTacticalCover(enemy, enemy.coverKey);
        if (fresh) {
          enemy.coverPos = fresh.coverPos;
          enemy.peekPos = fresh.peekPos;
          enemy.coverKey = fresh.coverKey;
          enemy.peekSign = fresh.peekSign;
          enemy.aiState = 'seek_cover';
          enemy.stateTimer = 2.8;
        } else {
          enemy.coverTimer = 0.85;
        }
      }
    }

    const kbMul = enemy.isBoss ? 0.38 : 1.0;
    enemy.velocity.x += rayDir.x * (isHead ? 3.8 : 2.4) * kbMul;
    enemy.velocity.z += rayDir.z * (isHead ? 3.8 : 2.4) * kbMul;

    enemy.rig.hpBarGroup.visible = true;
    const ratio = Math.max(0, enemy.hp / enemy.maxHp);
    enemy.rig.hpBarFill.scale.x = Math.max(0.001, ratio);
    enemy.rig.hpBarFill.position.x = -(1 - ratio) * 0.4;

    this.spawnScrapBurst(hitPoint, _up, isHead ? 8 : 5, isHead);

    if (enemy.hp <= 0) {
      this.destroyEnemy(idx, isHead);
      return 'kill';
    }
    this.hudDirty = true;
    return isHead ? 'head' : 'body';
  }

  private shatterBossArmor(boss: ActiveEnemy): void {
    boss.armor = 0;
    if (boss.rig.bossArmorGroup && boss.rig.bossArmorGroup.visible) {
      boss.rig.bossArmorGroup.visible = false;
      // Remove armor plates from enemyHitMeshes so future shots hit torso directly
      boss.rig.hitMeshes = boss.rig.hitMeshes.filter((m) => m.userData.hitZone !== 'armor');
      this.rebuildEnemyHitMeshCache();
    }
    _vecC.copy(boss.position).add(new THREE.Vector3(0, 1.5, 0));
    this.spawnScrapBurst(_vecC, _up, 26, true);
    this.sound.playCrateBreak();
    this.showNotice('Paketband-Panzerung abgesprengt — voller Schaden!');
    this.hudDirty = true;
  }

  private triggerBossPhase2(boss: ActiveEnemy): void {
    if (boss.bossPhase >= 2) return;
    boss.bossPhase = 2;
    if (boss.armor > 0) {
      this.shatterBossArmor(boss);
    }
    this.sound.playBossPhaseShift();
    this.showBanner('Phase 2 · Boss ruft Verstärkung!', 2.9);

    if (!boss.bossReinforcementsSpawned) {
      boss.bossReinforcementsSpawned = true;
      const room = this.rooms[boss.roomId];
      if (room) {
        const waveTypes: EnemyArchetype[] = ['origami', 'origami', 'runner'];
        for (let k = 0; k < this.challengeProfile.bossExtraReinforcements; k++) {
          waveTypes.push(k % 2 === 0 ? 'runner' : 'origami');
        }
        for (const t of waveTypes) {
          const spec = ENEMY_SPECS[t];
          const spot =
            this.findFreeSpotInRoom(room, spec.radius, 5.2) ??
            this.findFreeSpotInRoom(room, spec.radius, 2.5);
          if (!spot) continue;
          const spawned = this.spawnActiveEnemy(
            {
              roomId: boss.roomId,
              type: t,
              role: t === 'origami' ? 'flank' : 'guard',
              position: spot,
              facingYaw: Math.atan2(this.playerPos.x - spot.x, this.playerPos.z - spot.z),
            },
            true
          );
          _vecC.copy(spawned.position).add(new THREE.Vector3(0, 1.1, 0));
          this.spawnScrapBurst(_vecC, _up, 12, true);
        }
        this.rebuildEnemyHitMeshCache();
      }
    }
    this.hudDirty = true;
  }

  private triggerBossPhase3(boss: ActiveEnemy): void {
    if (boss.bossPhase >= 3) return;
    boss.bossPhase = 3;
    this.sound.playBossPhaseShift();
    this.showBanner('Phase 3 · Zerknitter-Raserei!', 3.0);
    this.showNotice('Ober-Paket-Boss zerlegt jetzt Deckungen mit Knall-Knäueln!');
    this.roomGrenadeCooldown.set(boss.roomId, 0.5);
    this.cameraShake = Math.max(this.cameraShake, 0.16);
    this.hudDirty = true;
  }

  private destroyEnemy(index: number, wasHeadshot: boolean): void {
    const enemy = this.enemies[index];
    const spec = ENEMY_SPECS[enemy.type];

    _vecC.copy(enemy.position).add(new THREE.Vector3(0, spec.height * 0.55, 0));
    this.spawnScrapBurst(_vecC, _up, enemy.isBoss ? 32 : 16, true);
    this.sound.playEnemyDestroy();

    this.kills += 1;
    if (wasHeadshot) {
      this.headshots += 1;
      this.addRunCurrency('headshotBonuses', 5, '+5 Papp-Taler · Kopftreffer');
    }
    const basePts = enemy.isBoss ? 750 : spec.scoreValue;
    this.score += basePts + (wasHeadshot ? 50 : 0);

    // Spawn physical 3D Papp-Taler coin drops from defeated enemy
    this.spawnEnemyCoinDrops(enemy);

    // Tactical drop discipline: ammo when running low, scarce medkits so side rooms stay vital
    const activeAmmo = this.ammo[this.activeWeapon];
    const activeSpec = this.weaponSpecs[this.activeWeapon];
    const lowOnAmmo =
      activeSpec.maxReserve !== -1 &&
      activeAmmo.reserve <= activeSpec.magSize;
    if (this.pickups.length < 12) {
      const needHp = this.hp < 58;
      if (lowOnAmmo) {
        this.spawnPickupAt('ammo', enemy.position.x, enemy.position.z);
      } else if (needHp && Math.random() < this.challengeProfile.medkitDropChance * (enemy.type === 'brute' ? 1.8 : 1.0)) {
        this.spawnPickupAt('medkit', enemy.position.x, enemy.position.z);
      } else if (enemy.type === 'brute' && Math.random() < 0.55) {
        this.spawnPickupAt('ammo', enemy.position.x, enemy.position.z);
      }
    }

    const fallenPos = enemy.position.clone();
    const fallenRoomId = enemy.roomId;

    this.scene.remove(enemy.rig.root);
    enemy.rig.flashMaterials.forEach((m) => m.dispose());
    this.enemies.splice(index, 1);
    this.rebuildEnemyHitMeshCache();
    this.notifyEnemiesOfFallenAlly(fallenPos, fallenRoomId);
    this.hudDirty = true;
  }

  // ==================== Destructible Cardboard Cover Crates ====================

  private damageCrate(
    crateId: number,
    damage: number,
    hitPoint: THREE.Vector3,
    normal: THREE.Vector3,
    silent = false
  ): void {
    const crate = this.destructibleCrates.find((c) => c.id === crateId);
    if (!crate || crate.destroyed) return;

    crate.hp -= damage;
    crate.shakeTimer = 0.16;
    this.spawnScrapBurst(hitPoint, normal, damage >= 60 ? 10 : 4, damage >= 60);

    if (crate.hp <= 0) {
      this.shatterCrate(crate);
      return;
    }

    if (!silent) {
      this.sound.playCrateHit();
    }

    const ratio = crate.hp / crate.maxHp;
    if (ratio <= 0.34 && crate.damageStage < 2) {
      crate.damageStage = 2;
      crate.crackStage1.visible = true;
      crate.crackStage2.visible = true;
      crate.bodyMat.color.setHex(0xcab69b);
      crate.group.rotation.z = (crate.id % 2 === 0 ? 1 : -1) * 0.045;
      crate.group.scale.set(1.02, 0.94, 1.02);
    } else if (ratio <= 0.67 && crate.damageStage < 1) {
      crate.damageStage = 1;
      crate.crackStage1.visible = true;
      crate.bodyMat.color.setHex(0xe4d5be);
      crate.group.rotation.z = (crate.id % 2 === 0 ? 1 : -1) * 0.02;
      crate.group.scale.set(1.01, 0.975, 1.01);
    }
  }

  private shatterCrate(crate: DestructibleCrate): void {
    crate.destroyed = true;
    crate.hp = 0;
    crate.group.visible = false;
    crate.collider.enabled = false;
    crate.bodyMesh.userData.isDestroyedCover = true;
    this.refreshActiveEnvMeshes();

    this.spawnScrapBurst(crate.center, _up, 22, true);
    this.sound.playCrateBreak();

    // Flush any ranged enemies who were taking cover behind this now-destroyed crate
    const destroyedKey = `${Math.round(crate.center.x * 2)},${Math.round(crate.center.z * 2)}`;
    for (const enemy of this.enemies) {
      if (enemy.coverKey === destroyedKey) {
        enemy.coverKey = null;
        enemy.coverPos = null;
        enemy.peekPos = null;
        if (
          enemy.aiState === 'in_cover' ||
          enemy.aiState === 'seek_cover' ||
          enemy.aiState === 'peek_fire'
        ) {
          enemy.aiState = enemy.type === 'brute' ? 'suppress' : 'combat';
          enemy.coverEvalTimer = 0.25;
        }
      }
    }
  }

  private findDestructibleCrateAtPoint(x: number, y: number, z: number): DestructibleCrate | null {
    const pad = 0.16;
    for (let i = 0; i < this.destructibleCrates.length; i++) {
      const crate = this.destructibleCrates[i];
      if (crate.destroyed) continue;
      const c = crate.collider;
      if (
        x >= c.minX - pad &&
        x <= c.maxX + pad &&
        y >= c.minY - pad &&
        y <= c.maxY + pad &&
        z >= c.minZ - pad &&
        z <= c.maxZ + pad
      ) {
        return crate;
      }
    }
    return null;
  }

  private updateDestructibleCrates(dt: number): void {
    for (let i = 0; i < this.destructibleCrates.length; i++) {
      const crate = this.destructibleCrates[i];
      if (crate.destroyed || crate.shakeTimer <= 0) continue;
      crate.shakeTimer = Math.max(0, crate.shakeTimer - dt);
      if (crate.shakeTimer > 0) {
        const mag = (crate.shakeTimer / 0.16) * 0.055;
        crate.group.position.set(
          crate.basePos.x + (Math.random() - 0.5) * mag,
          crate.basePos.y,
          crate.basePos.z + (Math.random() - 0.5) * mag
        );
      } else {
        crate.group.position.copy(crate.basePos);
      }
    }
  }

  // ==================== Procedural Room Tactical Enemy AI ====================

  private isClosedGateBetween(x1: number, z1: number, x2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    for (const gate of this.gates) {
      if (gate.isOpen) continue;
      const c = gate.collider;
      const minX = c.minX - 0.25;
      const maxX = c.maxX + 0.25;
      const minZ = c.minZ - 0.25;
      const maxZ = c.maxZ + 0.25;

      let tMin = 0;
      let tMax = 1;
      if (Math.abs(dx) < 1e-6) {
        if (x1 < minX || x1 > maxX) continue;
      } else {
        let t1 = (minX - x1) / dx;
        let t2 = (maxX - x1) / dx;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }
      if (Math.abs(dz) < 1e-6) {
        if (z1 < minZ || z1 > maxZ) continue;
      } else {
        let t1 = (minZ - z1) / dz;
        let t2 = (maxZ - z1) / dz;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }
      return true;
    }
    return false;
  }

  private isEnemyBlockedByGate(enemy: ActiveEnemy): boolean {
    if (!this.reachableRoomIds.has(enemy.roomId)) return true;
    return this.isClosedGateBetween(
      this.playerPos.x,
      this.playerPos.z,
      enemy.position.x,
      enemy.position.z
    );
  }

  private isAlertState(state: EnemyAiState): boolean {
    return (
      state === 'suspicious' ||
      state === 'combat' ||
      state === 'cover' ||
      state === 'retreat' ||
      state === 'investigate' ||
      state === 'search' ||
      state === 'seek_cover' ||
      state === 'in_cover' ||
      state === 'peek_fire' ||
      state === 'suppress' ||
      state === 'advance'
    );
  }

  private isCombatState(state: EnemyAiState): boolean {
    return (
      this.isAlertState(state) &&
      state !== 'suspicious' &&
      state !== 'investigate' &&
      state !== 'search'
    );
  }

  private assignInitialCombatState(enemy: ActiveEnemy): void {
    const spec = ENEMY_SPECS[enemy.type];
    if (spec.ranged) {
      const cover = this.findTacticalCover(enemy, null);
      if (cover) {
        enemy.coverPos = cover.coverPos;
        enemy.peekPos = cover.peekPos;
        enemy.coverKey = cover.coverKey;
        enemy.peekSign = cover.peekSign;
        enemy.aiState = 'seek_cover';
        enemy.stateTimer = 3.0;
        return;
      }
      enemy.aiState = enemy.type === 'brute' ? 'suppress' : 'combat';
      return;
    }
    enemy.aiState = 'advance';
  }

  private alertEnemy(enemy: ActiveEnemy): void {
    const wasNotCombat = !this.isCombatState(enemy.aiState);
    enemy.awareness = 1;
    enemy.suspicionHoldTimer = 0;
    enemy.suspicionSoundPlayed = true;
    enemy.lastKnownPlayerPos.copy(this.playerPos);
    enemy.losLostTimer = 0;

    if (wasNotCombat) {
      enemy.alertFlashTimer = 1.65;
      this.sound.playEnemyAlerted();
      this.assignInitialCombatState(enemy);
      this.hudDirty = true;
    }
  }

  private raiseEnemySuspicion(
    enemy: ActiveEnemy,
    amount: number,
    targetPos: THREE.Vector3,
    allowFullAlert = false,
    playCue = true
  ): void {
    if (this.isCombatState(enemy.aiState)) return;

    const cap = allowFullAlert ? 1.0 : 0.92;
    enemy.awareness = Math.min(cap, enemy.awareness + amount);
    enemy.suspicionHoldTimer = Math.max(enemy.suspicionHoldTimer, 1.35);
    enemy.lastKnownPlayerPos.copy(targetPos);
    enemy.losLostTimer = 0;

    if (playCue && !enemy.suspicionSoundPlayed && enemy.awareness >= 0.28) {
      enemy.suspicionSoundPlayed = true;
      this.sound.playEnemySuspicious();
    }

    if (enemy.awareness >= 1.0 && allowFullAlert) {
      this.alertEnemy(enemy);
      return;
    }

    if (enemy.awareness >= 0.58) {
      if (enemy.aiState !== 'investigate') {
        enemy.aiState = 'investigate';
        this.hudDirty = true;
      }
    } else if (enemy.awareness >= 0.3) {
      if (
        enemy.aiState === 'patrol' ||
        enemy.aiState === 'guard' ||
        enemy.aiState === 'ambush'
      ) {
        enemy.aiState = 'suspicious';
        this.hudDirty = true;
      }
    }
  }

  private notifyEnemiesOfGunshot(soundProfile: SoundProfile): void {
    // Per-weapon gunshot loudness with physical wall/cover sound damping (no wallhack!)
    const baseRadius = GUNSHOT_HEAR_RADIUS[soundProfile] ?? 18.0;
    const playerEyeY = this.playerPos.y + this.getCurrentEyeHeight();

    for (const enemy of this.enemies) {
      if (this.isEnemyBlockedByGate(enemy)) continue;
      const dist = enemy.position.distanceTo(this.playerPos);
      if (dist > baseRadius) continue;

      const enemyEyeY = enemy.position.y + ENEMY_SPECS[enemy.type].height * 0.72;
      const clearPath = this.hasLineOfSightBetween(
        this.playerPos.x,
        playerEyeY,
        this.playerPos.z,
        enemy.position.x,
        enemyEyeY,
        enemy.position.z
      );
      const effectiveRadius = clearPath ? baseRadius : baseRadius * 0.62;
      if (dist > effectiveRadius) continue;

      if (!this.isCombatState(enemy.aiState)) {
        if (clearPath && dist < effectiveRadius * 0.72) {
          // Heard & directly saw the muzzle flash -> immediate alert
          this.alertEnemy(enemy);
        } else {
          const proximity = 1 - dist / Math.max(0.01, effectiveRadius);
          const bump = clearPath ? 0.56 + proximity * 0.32 : 0.42 + proximity * 0.36;
          this.raiseEnemySuspicion(enemy, bump, this.playerPos, false);
        }
      } else if (enemy.losLostTimer > 0.35) {
        enemy.lastKnownPlayerPos.copy(this.playerPos);
      }
    }
  }

  private notifyAlliesOfEnemyGunfire(shooter: ActiveEnemy): void {
    if (shooter.gunfireNotifyCd > 0) return;
    shooter.gunfireNotifyCd = 1.1;

    // Nearby allies react organically when they hear a comrade's weapon fire (no telepathy)
    const baseRadius = shooter.type === 'brute' ? 16.5 : 14.5;
    const shooterEyeY = shooter.position.y + ENEMY_SPECS[shooter.type].height * 0.72;

    for (const ally of this.enemies) {
      if (ally.id === shooter.id) continue;
      if (this.isCombatState(ally.aiState)) continue;
      if (this.isEnemyBlockedByGate(ally)) continue;

      const dist = ally.position.distanceTo(shooter.position);
      if (dist > baseRadius) continue;

      const allyEyeY = ally.position.y + ENEMY_SPECS[ally.type].height * 0.72;
      const clearPath = this.hasLineOfSightBetween(
        shooter.position.x,
        shooterEyeY,
        shooter.position.z,
        ally.position.x,
        allyEyeY,
        ally.position.z
      );
      const effectiveRadius = clearPath ? baseRadius : baseRadius * 0.62;
      if (dist > effectiveRadius) continue;

      // Head toward the gunfire / skirmish area without receiving hidden player coordinates
      _vecC.set(
        THREE.MathUtils.lerp(shooter.position.x, shooter.lastKnownPlayerPos.x, 0.4),
        0,
        THREE.MathUtils.lerp(shooter.position.z, shooter.lastKnownPlayerPos.z, 0.4)
      );
      const proximity = 1 - dist / Math.max(0.01, effectiveRadius);
      const bump = clearPath ? 0.54 + proximity * 0.28 : 0.38 + proximity * 0.28;
      this.raiseEnemySuspicion(ally, bump, _vecC, false);
    }
  }

  private notifyEnemiesOfNoise(
    origin: THREE.Vector3,
    baseRadius: number,
    wallDamping: number,
    closeThreshold: number
  ): void {
    for (const enemy of this.enemies) {
      if (this.isEnemyBlockedByGate(enemy)) continue;
      const dist = enemy.position.distanceTo(origin);
      if (dist > baseRadius) continue;

      const enemyEyeY = enemy.position.y + ENEMY_SPECS[enemy.type].height * 0.7;
      const clearPath = this.hasLineOfSightBetween(
        origin.x,
        origin.y + 0.85,
        origin.z,
        enemy.position.x,
        enemyEyeY,
        enemy.position.z
      );
      const effectiveRadius = clearPath ? baseRadius : baseRadius * wallDamping;
      if (dist > effectiveRadius) continue;

      if (!this.isCombatState(enemy.aiState)) {
        const proximity = 1 - dist / Math.max(0.01, effectiveRadius);
        const isVeryClose = dist <= closeThreshold && (clearPath || dist <= 3.0);
        const bump = isVeryClose
          ? 0.62 + proximity * 0.22
          : 0.26 + proximity * 0.34;
        this.raiseEnemySuspicion(enemy, bump, origin, false);
      } else if (enemy.losLostTimer > 0.6) {
        // Combat enemy who lost sight hears nearby movement and updates search anchor
        enemy.lastKnownPlayerPos.copy(origin);
      }
    }
  }

  private notifyEnemiesOfNearMiss(
    rayOrigin: THREE.Vector3,
    impactPoint: THREE.Vector3,
    hitSurface: boolean
  ): void {
    _segVec.copy(impactPoint).sub(rayOrigin);
    const segLenSq = _segVec.lengthSq();
    if (segLenSq < 0.001) return;

    for (const enemy of this.enemies) {
      if (this.isCombatState(enemy.aiState)) continue;
      if (this.isEnemyBlockedByGate(enemy)) continue;

      const chestY = enemy.position.y + ENEMY_SPECS[enemy.type].height * 0.58;
      let triggered = false;
      let veryClose = false;

      // 1. Bullet impact right next to enemy (e.g. crate or wall beside them, even silenced!)
      if (hitSurface) {
        const dxI = impactPoint.x - enemy.position.x;
        const dyI = impactPoint.y - chestY;
        const dzI = impactPoint.z - enemy.position.z;
        const impactDist = Math.hypot(dxI, dyI, dzI);
        if (impactDist < 4.8) {
          const canSeeImpact = this.hasLineOfSightBetween(
            enemy.position.x,
            chestY,
            enemy.position.z,
            impactPoint.x,
            impactPoint.y,
            impactPoint.z
          );
          if (canSeeImpact || impactDist < 2.3) {
            triggered = true;
            if (impactDist < 2.6) veryClose = true;
          }
        }
      }

      // 2. Supersonic/dart whizz-by right past an unalarmed enemy's head
      if (!triggered) {
        const t = THREE.MathUtils.clamp(
          ((enemy.position.x - rayOrigin.x) * _segVec.x +
            (chestY - rayOrigin.y) * _segVec.y +
            (enemy.position.z - rayOrigin.z) * _segVec.z) /
            segLenSq,
          0,
          1
        );
        const cx = rayOrigin.x + _segVec.x * t;
        const cy = rayOrigin.y + _segVec.y * t;
        const cz = rayOrigin.z + _segVec.z * t;
        const whizzDist = Math.hypot(cx - enemy.position.x, cy - chestY, cz - enemy.position.z);
        if (whizzDist < 1.65) {
          triggered = true;
          veryClose = true;
        }
      }

      if (!triggered) continue;

      const canSeeShooter = this.hasLineOfSightFromPoint(
        enemy.position.x,
        ENEMY_SPECS[enemy.type].height * 0.78,
        enemy.position.z
      );

      if (canSeeShooter) {
        this.alertEnemy(enemy);
      } else {
        // React toward incoming fire direction without wallhacking hidden shooter
        _vecC.set(
          THREE.MathUtils.lerp(impactPoint.x, rayOrigin.x, 0.35),
          0,
          THREE.MathUtils.lerp(impactPoint.z, rayOrigin.z, 0.35)
        );
        this.raiseEnemySuspicion(enemy, veryClose ? 0.78 : 0.56, _vecC, false);
      }
    }
  }

  private notifyEnemiesOfFallenAlly(fallenPos: THREE.Vector3, fallenRoomId: number): void {
    for (const enemy of this.enemies) {
      if (this.isCombatState(enemy.aiState)) continue;
      if (this.isEnemyBlockedByGate(enemy)) continue;

      const dx = fallenPos.x - enemy.position.x;
      const dz = fallenPos.z - enemy.position.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const maxSightDist = enemy.roomId === fallenRoomId ? 16.5 : 11.0;
      if (dist > maxSightDist) continue;

      const eyeY = enemy.position.y + ENEMY_SPECS[enemy.type].height * 0.78;
      const seesBody = this.hasLineOfSightBetween(
        enemy.position.x,
        eyeY,
        enemy.position.z,
        fallenPos.x,
        fallenPos.y + 0.85,
        fallenPos.z
      );
      if (!seesBody) continue;

      const fwdX = Math.sin(enemy.yaw);
      const fwdZ = Math.cos(enemy.yaw);
      const dot = fwdX * (dx / dist) + fwdZ * (dz / dist);
      // Witnessed ally fall in vision cone (~±75°) or heard them collapse close by (<6.5 m)
      if (dot < 0.25 && dist > 6.5) continue;

      const canSeePlayer = this.hasLineOfSightFromPoint(enemy.position.x, eyeY, enemy.position.z);
      if (canSeePlayer) {
        this.alertEnemy(enemy);
      } else {
        this.raiseEnemySuspicion(enemy, 0.74, fallenPos, false);
      }
    }
  }

  private rebuildEnemyHitMeshCache(): void {
    this.enemyHitMeshes = [];
    for (const enemy of this.enemies) {
      for (const mesh of enemy.rig.hitMeshes) {
        this.enemyHitMeshes.push(mesh);
      }
    }
  }

  private findTacticalCover(
    enemy: ActiveEnemy,
    avoidKey: string | null
  ): { coverPos: THREE.Vector3; peekPos: THREE.Vector3 | null; coverKey: string; peekSign: number } | null {
    const spec = ENEMY_SPECS[enemy.type];
    const radius = enemy.isBoss ? spec.radius * 1.18 : spec.radius;
    const room = this.rooms[enemy.roomId];

    // Reserve cover spots so squadmates spread out across different crates & baffles
    const claimedKeys = new Set<string>();
    for (const other of this.enemies) {
      if (other.id !== enemy.id && other.coverKey) {
        claimedKeys.add(other.coverKey);
      }
    }

    let bestScore = -Infinity;
    let bestCoverX = 0;
    let bestCoverZ = 0;
    let bestPeekX = 0;
    let bestPeekZ = 0;
    let bestHasPeek = false;
    let bestKey = '';
    let bestSign = enemy.peekSign;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false) continue;
      if (c.maxY < 1.15 || c.minY > 0.35) continue;

      const sizeX = c.maxX - c.minX;
      const sizeZ = c.maxZ - c.minZ;
      // Eligible cover: crates, tape rolls, glue pillars, baffle divider walls (skip huge perimeter walls)
      if (sizeX < 0.65 || sizeZ < 0.65 || sizeX > 6.6 || sizeZ > 6.6) continue;

      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;

      // Stay near the enemy's room or tactical engagement area
      const distEnemyCenter = Math.hypot(cx - enemy.position.x, cz - enemy.position.z);
      if (distEnemyCenter > 13.5) continue;
      if (
        room &&
        (cx < room.minX - 2.0 || cx > room.maxX + 2.0 || cz < room.minZ - 2.0 || cz > room.maxZ + 2.0) &&
        distEnemyCenter > 8.5
      ) {
        continue;
      }

      const key = `${Math.round(cx * 2)},${Math.round(cz * 2)}`;
      if (claimedKeys.has(key)) continue;

      // Vector from player to cover center -> place cover spot on the protected opposite face
      const p2cX = cx - this.playerPos.x;
      const p2cZ = cz - this.playerPos.z;
      const p2cDist = Math.hypot(p2cX, p2cZ);
      if (p2cDist < 4.2 || p2cDist > 21.5) continue;
      const awayX = p2cX / p2cDist;
      const awayZ = p2cZ / p2cDist;

      let coverX = cx;
      let coverZ = cz;
      if (Math.abs(awayX) * sizeZ > Math.abs(awayZ) * sizeX) {
        coverX = cx + Math.sign(awayX) * (sizeX * 0.5 + radius + 0.28);
      } else {
        coverZ = cz + Math.sign(awayZ) * (sizeZ * 0.5 + radius + 0.28);
      }

      if (
        coverX < this.worldBounds.minX + 1.1 ||
        coverX > this.worldBounds.maxX - 1.1 ||
        coverZ < this.worldBounds.minZ + 1.1 ||
        coverZ > this.worldBounds.maxZ - 1.1
      ) {
        continue;
      }
      if (this.collidesXZ(coverX, coverZ, radius + 0.06)) continue;

      const distFromPlayer = Math.hypot(coverX - this.playerPos.x, coverZ - this.playerPos.z);
      if (distFromPlayer < 4.8 || distFromPlayer > 21.0) continue;

      // Verify crouched cover position is actually shielded from player line of sight
      if (this.hasLineOfSightFromPoint(coverX, 1.04, coverZ)) continue;

      // Evaluate left & right peek spots stepping out laterally past the cover corner
      const latX = -awayZ;
      const latZ = awayX;
      const edgeOffset =
        Math.abs(latX) * (sizeX * 0.5) + Math.abs(latZ) * (sizeZ * 0.5) + radius + 0.44;

      let foundPeek = false;
      let candPeekX = coverX;
      let candPeekZ = coverZ;
      let candSign = enemy.peekSign;

      const firstSign = enemy.strafeSign >= 0 ? 1 : -1;
      for (const s of [firstSign, -firstSign]) {
        const px = coverX + latX * edgeOffset * s - awayX * 0.18;
        const pz = coverZ + latZ * edgeOffset * s - awayZ * 0.18;
        if (this.collidesXZ(px, pz, radius + 0.05)) continue;
        if (this.hasLineOfSightFromPoint(px, 1.46, pz)) {
          foundPeek = true;
          candPeekX = px;
          candPeekZ = pz;
          candSign = s;
          break;
        }
      }

      const distToEnemy = Math.hypot(coverX - enemy.position.x, coverZ - enemy.position.z);
      const idealDist = enemy.type === 'brute' ? 12.5 : 10.2;
      let score =
        (foundPeek ? 30 : 0) -
        distToEnemy * 1.45 -
        Math.abs(distFromPlayer - idealDist) * 0.85 +
        (c.maxY >= 1.35 && c.maxY <= 2.4 ? 3.5 : 0);

      if (avoidKey && key === avoidKey) score -= 22;

      if (score > bestScore) {
        bestScore = score;
        bestCoverX = coverX;
        bestCoverZ = coverZ;
        bestPeekX = candPeekX;
        bestPeekZ = candPeekZ;
        bestHasPeek = foundPeek;
        bestKey = key;
        bestSign = candSign;
      }
    }

    if (bestScore === -Infinity || !bestHasPeek) return null;
    return {
      coverPos: new THREE.Vector3(bestCoverX, 0, bestCoverZ),
      peekPos: new THREE.Vector3(bestPeekX, 0, bestPeekZ),
      coverKey: bestKey,
      peekSign: bestSign,
    };
  }

  private updateRoomSquads(dt: number): void {
    // Track how long player camps/holds behind cover in one spot
    const campDx = this.playerPos.x - this.playerCampAnchor.x;
    const campDz = this.playerPos.z - this.playerCampAnchor.z;
    if (campDx * campDx + campDz * campDz < 2.6 * 2.6) {
      this.playerCampTimer += dt * (this.isCrouching ? 1.35 : 1.0);
    } else {
      this.playerCampAnchor.copy(this.playerPos);
      this.playerCampTimer = 0;
    }

    // Decrement per-room paper-bomb cooldowns
    for (const [rid, cd] of this.roomGrenadeCooldown.entries()) {
      if (cd <= dt) {
        this.roomGrenadeCooldown.delete(rid);
      } else {
        this.roomGrenadeCooldown.set(rid, cd - dt);
      }
    }

    // Reset per-tick flanker flag before assigning strict room roles
    for (const e of this.enemies) {
      e.isAssignedFlanker = false;
    }

    // Group active combat enemies by room to coordinate roles: shooters hold cover, max 1 flanker advances
    const byRoom = new Map<number, ActiveEnemy[]>();
    for (const e of this.enemies) {
      if (!this.isCombatState(e.aiState) || this.isEnemyBlockedByGate(e)) continue;
      let list = byRoom.get(e.roomId);
      if (!list) {
        list = [];
        byRoom.set(e.roomId, list);
      }
      list.push(e);
    }

    const playerStartedReload = this.isReloading && !this.wasPlayerReloading;
    this.wasPlayerReloading = this.isReloading;

    for (const [, squad] of byRoom.entries()) {
      const origamis = squad.filter((e) => e.type === 'origami');
      const runners = squad.filter((e) => e.type === 'runner');

      // Assign AT MOST 1 active flanker per room: prefer closest Origami, else 1 Runner only if >=2 runners
      let chosenFlanker: ActiveEnemy | null = null;
      const flankPool =
        origamis.length > 0 ? origamis : runners.length >= 2 ? runners : [];

      if (flankPool.length > 0) {
        let best = flankPool[0];
        let bestD = best.position.distanceTo(this.playerPos);
        for (let i = 1; i < flankPool.length; i++) {
          const d = flankPool[i].position.distanceTo(this.playerPos);
          if (d < bestD) {
            bestD = d;
            best = flankPool[i];
          }
        }
        chosenFlanker = best;
        chosenFlanker.isAssignedFlanker = true;
      }

      let allLostLos = true;
      for (const e of squad) {
        if (e.losLostTimer < 1.35) allLostLos = false;
        if (e.isAssignedFlanker) {
          e.squadRole = 'advance';
        } else if (e.type === 'brute') {
          e.squadRole = 'suppress';
        } else {
          // Non-flanker shooters hold cover; secondary Origamis wait on a wider flank ring
          e.squadRole = 'cover_fire';
        }
      }

      // Reactive Tactic #1: Only the 1 active flanker pushes a reload — and only if they actually see it!
      if (
        playerStartedReload &&
        chosenFlanker &&
        chosenFlanker.losLostTimer < 0.85 &&
        chosenFlanker.position.distanceTo(this.playerPos) < 18.0
      ) {
        chosenFlanker.reloadRushTimer = Math.max(1.75, this.reloadDuration + 0.45);
        chosenFlanker.coverPos = null;
        chosenFlanker.peekPos = null;
        chosenFlanker.coverKey = null;
        chosenFlanker.aiState = 'advance';
      }

      // Split up when player hides behind cover: max 1 sweeper investigates while shooters hold cover angles
      if (allLostLos && squad.length >= 2) {
        const alreadySweeping = squad.some((e) => e.aiState === 'investigate');
        if (!alreadySweeping) {
          const sweeper =
            chosenFlanker ??
            squad.find((e) => e.type !== 'brute') ??
            null;
          if (sweeper && sweeper.type !== 'brute') {
            sweeper.aiState = 'investigate';
            sweeper.coverPos = null;
            sweeper.peekPos = null;
            sweeper.coverKey = null;
          }
        }
      }
    }
  }

  private steerWithCorridorAvoidance(
    enemy: ActiveEnemy,
    desiredX: number,
    desiredZ: number,
    radius: number
  ): { x: number; z: number } {
    const len = Math.hypot(desiredX, desiredZ);
    if (len < 0.001) return { x: 0, z: 0 };
    const sx = desiredX / len;
    const sz = desiredZ / len;

    const probeDist = radius + 0.85;
    if (!this.collidesXZ(enemy.position.x + sx * probeDist, enemy.position.z + sz * probeDist, radius)) {
      return { x: sx, z: sz };
    }

    // Probe progressively wider steering angles around cardboard corners & S-bends
    const angles = [0.55, -0.55, 1.05, -1.05, 1.55, -1.55, 2.1, -2.1];
    for (const a of angles) {
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const tx = sx * cos - sz * sin;
      const tz = sx * sin + sz * cos;
      if (!this.collidesXZ(enemy.position.x + tx * probeDist, enemy.position.z + tz * probeDist, radius)) {
        return { x: tx, z: tz };
      }
    }
    return { x: sx * 0.3, z: sz * 0.3 };
  }

  private updateEnemies(dt: number): void {
    const horizPlayerSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      const spec = ENEMY_SPECS[enemy.type];
      const radius = enemy.isBoss ? spec.radius * 1.18 : spec.radius;

      // Decay tactical & detection timers
      if (enemy.repositionCooldown > 0) enemy.repositionCooldown = Math.max(0, enemy.repositionCooldown - dt);
      if (enemy.reloadRushTimer > 0) enemy.reloadRushTimer = Math.max(0, enemy.reloadRushTimer - dt);
      if (enemy.coverEvalTimer > 0) enemy.coverEvalTimer -= dt;
      if (enemy.throwAnimTimer > 0) enemy.throwAnimTimer = Math.max(0, enemy.throwAnimTimer - dt);
      if (enemy.recentDamage > 0) enemy.recentDamage = Math.max(0, enemy.recentDamage - dt * 14);
      if (enemy.coverTimer > 0) enemy.coverTimer -= dt;
      if (enemy.alertFlashTimer > 0) enemy.alertFlashTimer = Math.max(0, enemy.alertFlashTimer - dt);
      if (enemy.suspicionHoldTimer > 0) enemy.suspicionHoldTimer = Math.max(0, enemy.suspicionHoldTimer - dt);
      if (enemy.gunfireNotifyCd > 0) enemy.gunfireNotifyCd = Math.max(0, enemy.gunfireNotifyCd - dt);

      // Hit-flash emissive decay
      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer -= dt;
        const flashIntensity = enemy.hitFlashTimer > 0 ? 0.75 : 0;
        for (const mat of enemy.rig.flashMaterials) {
          mat.emissive.setHex(flashIntensity > 0 ? 0xff4422 : 0x000000);
          mat.emissiveIntensity = flashIntensity;
        }
      }

      if (enemy.rig.hpBarGroup.visible) {
        enemy.rig.hpBarGroup.lookAt(this.camera.position);
      }

      // Skip heavy AI calculations for enemies locked behind an unopened blast door
      const blockedByGate = this.isEnemyBlockedByGate(enemy);

      const dxPlayer = this.playerPos.x - enemy.position.x;
      const dzPlayer = this.playerPos.z - enemy.position.z;
      const distPlayer = Math.hypot(dxPlayer, dzPlayer) || 0.001;
      const dirToPlayerX = dxPlayer / distPlayer;
      const dirToPlayerZ = dzPlayer / distPlayer;

      const eyeH = spec.height * (enemy.crouchFactor > 0.5 ? 0.56 : 0.78);
      const canSeePlayer =
        !blockedByGate &&
        distPlayer < 25 &&
        this.hasLineOfSightFromPoint(enemy.position.x, eyeH, enemy.position.z);

      // ==================== 1. Gradual Visual Perception & Alert Curve ====================
      const fwdX = Math.sin(enemy.yaw);
      const fwdZ = Math.cos(enemy.yaw);
      const dotToPlayer = fwdX * dirToPlayerX + fwdZ * dirToPlayerZ;
      const crouchSightMul = this.isCrouching ? 0.78 : 1.0;

      if (!this.isCombatState(enemy.aiState)) {
        let coneMul = 0;
        if (!blockedByGate && canSeePlayer) {
          if (enemy.aiState === 'ambush') {
            if (distPlayer < 9.5 * crouchSightMul) {
              coneMul = 1.45;
            } else if (dotToPlayer > 0.45 && distPlayer < 14.5 * crouchSightMul) {
              coneMul = 0.85;
            }
          } else {
            if (distPlayer < 3.6 * crouchSightMul) {
              coneMul = 1.15;
            } else if (dotToPlayer > 0.53 && distPlayer < 22 * crouchSightMul) {
              // Central vision cone (~±58°)
              coneMul = 1.0;
            } else if (dotToPlayer > 0.25 && distPlayer < 15 * crouchSightMul) {
              // Peripheral vision cone (~±75°, slower recognition)
              coneMul = 0.45;
            } else if (
              (enemy.aiState === 'investigate' || enemy.aiState === 'search') &&
              dotToPlayer > 0.16 &&
              distPlayer < 18 * crouchSightMul
            ) {
              coneMul = 0.75;
            }
          }
        }

        if (coneMul > 0) {
          // Distance-based recognition curve: close ~0.38s, mid ~1.0s, far ~2.0s
          let distRate: number;
          if (distPlayer < 5.0) {
            distRate = 2.65;
          } else if (distPlayer < 13.0) {
            distRate = THREE.MathUtils.lerp(1.5, 0.72, (distPlayer - 5.0) / 8.0);
          } else {
            distRate = THREE.MathUtils.lerp(0.72, 0.48, Math.min(1, (distPlayer - 13.0) / 9.0));
          }

          const stanceMul = this.isCrouching ? 0.58 : 1.0;
          const absLean = Math.abs(this.leanAmount);
          let leanDetectMul = 1.0;
          if (absLean > 0.35) {
            const bodyHidden = this.isPlayerTorsoHiddenFrom(
              enemy.position.x,
              eyeH,
              enemy.position.z
            );
            leanDetectMul = bodyHidden ? 0.58 : 0.85;
          }
          const moveMul =
            horizPlayerSpeed > WALK_SPEED * 1.1
              ? 1.35
              : horizPlayerSpeed < 0.45
              ? 0.85
              : 1.0;
          const alertBoost =
            enemy.aiState === 'suspicious' ||
            enemy.aiState === 'investigate' ||
            enemy.aiState === 'search'
              ? 1.35
              : 1.0;

          enemy.awareness = Math.min(
            1,
            enemy.awareness +
              distRate * coneMul * stanceMul * leanDetectMul * moveMul * alertBoost * dt
          );
          enemy.suspicionHoldTimer = 1.25;
          enemy.lastKnownPlayerPos.copy(this.playerPos);
          enemy.losLostTimer = 0;

          if (!enemy.suspicionSoundPlayed && enemy.awareness >= 0.28) {
            enemy.suspicionSoundPlayed = true;
            this.sound.playEnemySuspicious();
          }

          if (enemy.awareness >= 1.0) {
            this.alertEnemy(enemy);
          } else if (
            enemy.awareness >= 0.58 &&
            enemy.aiState !== 'investigate'
          ) {
            enemy.aiState = 'investigate';
            this.hudDirty = true;
          } else if (
            enemy.awareness >= 0.3 &&
            (enemy.aiState === 'patrol' ||
              enemy.aiState === 'guard' ||
              enemy.aiState === 'ambush')
          ) {
            enemy.aiState = 'suspicious';
            this.hudDirty = true;
          }
        } else {
          if (enemy.aiState === 'investigate' || enemy.aiState === 'search') {
            enemy.losLostTimer += dt;
          }
          if (enemy.suspicionHoldTimer <= 0 && enemy.awareness > 0) {
            enemy.awareness = Math.max(0, enemy.awareness - dt * 0.28);
          }
          if (enemy.aiState === 'suspicious' && enemy.awareness < 0.12) {
            enemy.aiState = enemy.patrolTarget ? 'patrol' : 'guard';
            enemy.suspicionSoundPlayed = false;
            enemy.baseYaw = enemy.yaw;
            this.hudDirty = true;
          }
        }
      } else {
        if (canSeePlayer) {
          enemy.awareness = 1;
          enemy.lastKnownPlayerPos.copy(this.playerPos);
          enemy.losLostTimer = 0;
        } else {
          enemy.losLostTimer += dt;
          const loseThreshold = enemy.type === 'brute' ? 4.6 : 3.2;
          if (
            enemy.losLostTimer > loseThreshold &&
            enemy.aiState !== 'in_cover' &&
            enemy.aiState !== 'peek_fire' &&
            enemy.aiState !== 'seek_cover'
          ) {
            enemy.aiState = 'investigate';
            enemy.awareness = 0.72;
            enemy.suspicionHoldTimer = 1.0;
          }
        }
      }

      // Fair target tracking: only track exact live player position while visible or within 0.65s of losing sight
      const knowsPlayerNow = canSeePlayer || enemy.losLostTimer <= 0.65;
      const targetX = knowsPlayerNow ? this.playerPos.x : enemy.lastKnownPlayerPos.x;
      const targetZ = knowsPlayerNow ? this.playerPos.z : enemy.lastKnownPlayerPos.z;
      const dxTarget = targetX - enemy.position.x;
      const dzTarget = targetZ - enemy.position.z;
      const distTarget = Math.hypot(dxTarget, dzTarget) || 0.001;
      const dirToTargetX = dxTarget / distTarget;
      const dirToTargetZ = dzTarget / distTarget;

      // ==================== 2. Separation Force ====================
      let sepX = 0;
      let sepZ = 0;
      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j) continue;
        const other = this.enemies[j];
        const ox = enemy.position.x - other.position.x;
        const oz = enemy.position.z - other.position.z;
        const odSq = ox * ox + oz * oz;
        const minGap = radius + ENEMY_SPECS[other.type].radius + 0.35;
        if (odSq > 0.0001 && odSq < minGap * minGap) {
          const od = Math.sqrt(odSq);
          const push = (minGap - od) / minGap;
          sepX += (ox / od) * push * 2.5;
          sepZ += (oz / od) * push * 2.5;
        }
      }

      // ==================== 3. Tactical Movement & Cover FSM ====================
      let moveX = sepX;
      let moveZ = sepZ;
      let desiredYaw = enemy.yaw;
      let targetCrouch = 0;
      let targetPeekLean = 0;

      if (enemy.aiState === 'patrol' && enemy.patrolTarget) {
        const target = enemy.patrolGoingToEnd ? enemy.patrolTarget : enemy.homePos;
        const tdx = target.x - enemy.position.x;
        const tdz = target.z - enemy.position.z;
        const tDist = Math.hypot(tdx, tdz);

        if (tDist < 0.45) {
          enemy.patrolPauseTimer -= dt;
          enemy.scanPhase += dt * 1.4;
          desiredYaw = Math.sin(enemy.scanPhase) * 0.45;
          if (enemy.patrolPauseTimer <= 0) {
            enemy.patrolGoingToEnd = !enemy.patrolGoingToEnd;
            enemy.patrolPauseTimer = 1.0 + Math.random() * 0.7;
          }
        } else {
          const steer = this.steerWithCorridorAvoidance(enemy, tdx, tdz, radius);
          const patrolSpeed = spec.speed * 0.42;
          moveX += steer.x * patrolSpeed;
          moveZ += steer.z * patrolSpeed;
          desiredYaw = Math.atan2(steer.x, steer.z);
        }
      } else if (enemy.aiState === 'guard' || enemy.aiState === 'ambush') {
        enemy.scanPhase += dt * 1.1;
        desiredYaw =
          enemy.baseYaw + Math.sin(enemy.scanPhase) * (enemy.aiState === 'ambush' ? 0.12 : 0.35);
      } else if (enemy.aiState === 'suspicious') {
        // Pause and turn curiously toward the perceived movement/sound
        const sdx = enemy.lastKnownPlayerPos.x - enemy.position.x;
        const sdz = enemy.lastKnownPlayerPos.z - enemy.position.z;
        if (Math.hypot(sdx, sdz) > 0.25) {
          desiredYaw = Math.atan2(sdx, sdz);
        }
      } else if (enemy.aiState === 'investigate') {
        const idx = enemy.lastKnownPlayerPos.x - enemy.position.x;
        const idz = enemy.lastKnownPlayerPos.z - enemy.position.z;
        const iDist = Math.hypot(idx, idz);
        if (iDist > 1.45) {
          const steer = this.steerWithCorridorAvoidance(enemy, idx, idz, radius);
          const speed = spec.speed * 0.78;
          moveX += steer.x * speed;
          moveZ += steer.z * speed;
          desiredYaw = Math.atan2(steer.x, steer.z);
        } else {
          // Arrived at last known spot without sighting player -> sweep & search genuinely (no wallhack!)
          enemy.aiState = 'search';
          enemy.stateTimer = enemy.isBoss ? 2.6 : 3.8 + Math.random() * 1.1;
          enemy.baseYaw = enemy.yaw;
          enemy.scanPhase = 0;
        }
      } else if (enemy.aiState === 'search') {
        enemy.stateTimer -= dt;
        enemy.scanPhase += dt * 2.1;
        desiredYaw = enemy.baseYaw + Math.sin(enemy.scanPhase) * 1.25;
        if (enemy.stateTimer <= 0) {
          // Player escaped cleanly -> de-escalate back to patrol or guard
          enemy.coverPos = null;
          enemy.peekPos = null;
          enemy.coverKey = null;
          enemy.burstRemaining = 0;
          enemy.reloadRushTimer = 0;
          enemy.awareness = 0;
          enemy.suspicionSoundPlayed = false;
          enemy.isAssignedFlanker = false;
          enemy.aiState = enemy.patrolTarget ? 'patrol' : 'guard';
          enemy.baseYaw = enemy.yaw;
          enemy.scanPhase = 0;
          this.hudDirty = true;
        }
      } else if (enemy.type === 'runner') {
        // ==================== KARTON-SCHÜTZE (RANGED COVER & PEEK RIFLEMAN) ====================
        desiredYaw = Math.atan2(dirToTargetX, dirToTargetZ);

        if (enemy.reloadRushTimer > 0) {
          // Punish player reload: break cover and press forward while firing!
          enemy.aiState = 'advance';
          if (distTarget > 4.6) {
            const wishX = dirToTargetX + -dirToTargetZ * 0.25 * enemy.strafeSign;
            const wishZ = dirToTargetZ + dirToTargetX * 0.25 * enemy.strafeSign;
            const steer = this.steerWithCorridorAvoidance(enemy, wishX, wishZ, radius);
            moveX += steer.x * spec.speed * 1.12;
            moveZ += steer.z * spec.speed * 1.12;
          }
        } else if (enemy.aiState === 'seek_cover') {
          targetCrouch = 0.28;
          enemy.stateTimer -= dt;
          if (!enemy.coverPos || enemy.stateTimer <= 0) {
            const fresh = this.findTacticalCover(enemy, enemy.coverKey);
            if (fresh) {
              enemy.coverPos = fresh.coverPos;
              enemy.peekPos = fresh.peekPos;
              enemy.coverKey = fresh.coverKey;
              enemy.peekSign = fresh.peekSign;
              enemy.stateTimer = 3.0;
            } else {
              enemy.aiState = 'combat';
            }
          }
          if (enemy.coverPos) {
            const cdx = enemy.coverPos.x - enemy.position.x;
            const cdz = enemy.coverPos.z - enemy.position.z;
            const cDist = Math.hypot(cdx, cdz);
            if (cDist < 0.55) {
              enemy.aiState = 'in_cover';
              enemy.stateTimer = 0.72 + Math.random() * 0.65;
            } else {
              const steer = this.steerWithCorridorAvoidance(enemy, cdx, cdz, radius);
              moveX += steer.x * spec.speed * 1.08;
              moveZ += steer.z * spec.speed * 1.08;
            }
          }
        } else if (enemy.aiState === 'in_cover') {
          targetCrouch = 1.0;
          enemy.stateTimer -= dt;

          // Hold tight against cover spot
          if (enemy.coverPos) {
            const cdx = enemy.coverPos.x - enemy.position.x;
            const cdz = enemy.coverPos.z - enemy.position.z;
            const cDist = Math.hypot(cdx, cdz);
            if (cDist > 0.28) {
              moveX += (cdx / cDist) * spec.speed * 0.65;
              moveZ += (cdz / cDist) * spec.speed * 0.65;
            }
          }

          // Re-check whether player flanked our crate or got too close!
          if (enemy.coverEvalTimer <= 0) {
            enemy.coverEvalTimer = 0.55;
            const flanked =
              distPlayer < 4.5 ||
              this.hasLineOfSightFromPoint(enemy.position.x, 1.04, enemy.position.z);
            if (flanked) {
              const fresh = this.findTacticalCover(enemy, enemy.coverKey);
              if (fresh) {
                enemy.coverPos = fresh.coverPos;
                enemy.peekPos = fresh.peekPos;
                enemy.coverKey = fresh.coverKey;
                enemy.peekSign = fresh.peekSign;
                enemy.aiState = 'seek_cover';
                enemy.stateTimer = 2.8;
              } else {
                enemy.aiState = 'retreat';
                enemy.coverPos = null;
                enemy.peekPos = null;
                enemy.coverKey = null;
              }
            }
          }

          if (enemy.aiState === 'in_cover' && enemy.stateTimer <= 0) {
            if (enemy.peekPos && distPlayer < spec.attackRange + 3) {
              enemy.aiState = 'peek_fire';
              enemy.stateTimer = 1.15 + Math.random() * 0.45;
              enemy.burstRemaining = 2 + (Math.random() < 0.48 ? 1 : 0);
              enemy.burstCooldown = 0.24;
            } else {
              enemy.aiState = 'combat';
            }
          }
        } else if (enemy.aiState === 'peek_fire') {
          targetCrouch = 0;
          targetPeekLean = enemy.peekSign;
          enemy.stateTimer -= dt;

          if (enemy.peekPos) {
            const pdx = enemy.peekPos.x - enemy.position.x;
            const pdz = enemy.peekPos.z - enemy.position.z;
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 0.26) {
              const steer = this.steerWithCorridorAvoidance(enemy, pdx, pdz, radius);
              moveX += steer.x * spec.speed * 0.95;
              moveZ += steer.z * spec.speed * 0.95;
            }
          }

          // After finishing burst or peek window, duck back behind cover (or rotate to fresh cover)
          if (enemy.stateTimer <= 0 || (enemy.burstRemaining <= 0 && enemy.burstCooldown <= -0.18)) {
            if (
              enemy.coverPos &&
              distPlayer > 5.0 &&
              !this.hasLineOfSightFromPoint(enemy.coverPos.x, 1.04, enemy.coverPos.z)
            ) {
              enemy.aiState = 'in_cover';
              enemy.stateTimer = 0.85 + Math.random() * 0.7;
            } else {
              const fresh = this.findTacticalCover(enemy, enemy.coverKey);
              if (fresh) {
                enemy.coverPos = fresh.coverPos;
                enemy.peekPos = fresh.peekPos;
                enemy.coverKey = fresh.coverKey;
                enemy.peekSign = fresh.peekSign;
                enemy.aiState = 'seek_cover';
                enemy.stateTimer = 2.8;
              } else {
                enemy.aiState = 'combat';
              }
            }
          }
        } else {
          // Open combat / advance / retreat fallback when no cover is nearby
          if (canSeePlayer && distPlayer < 6.2) {
            enemy.aiState = 'retreat';
            const steer = this.steerWithCorridorAvoidance(
              enemy,
              -dirToPlayerX + -dirToPlayerZ * 0.45 * enemy.strafeSign,
              -dirToPlayerZ + dirToPlayerX * 0.45 * enemy.strafeSign,
              radius
            );
            moveX += steer.x * spec.speed * 0.9;
            moveZ += steer.z * spec.speed * 0.9;
          } else if (enemy.isAssignedFlanker && enemy.squadRole === 'advance' && distTarget > 7.5) {
            enemy.aiState = 'advance';
            const wishX = dirToTargetX + -dirToTargetZ * 0.42 * enemy.strafeSign;
            const wishZ = dirToTargetZ + dirToTargetX * 0.42 * enemy.strafeSign;
            const steer = this.steerWithCorridorAvoidance(enemy, wishX, wishZ, radius);
            moveX += steer.x * spec.speed * 0.94;
            moveZ += steer.z * spec.speed * 0.94;
          } else if (!canSeePlayer || distPlayer > spec.attackRange * 0.94) {
            enemy.aiState = 'combat';
            const steer = this.steerWithCorridorAvoidance(enemy, dirToTargetX, dirToTargetZ, radius);
            moveX += steer.x * spec.speed * 0.84;
            moveZ += steer.z * spec.speed * 0.84;
          } else {
            // Non-flanker shooters hold firing range & strafe laterally while seeking cover
            enemy.strafePhase += dt * 1.9;
            if (Math.sin(enemy.strafePhase) < -0.95) enemy.strafeSign *= -1;
            const strafeX = -dirToPlayerZ * enemy.strafeSign;
            const strafeZ = dirToPlayerX * enemy.strafeSign;
            const steer = this.steerWithCorridorAvoidance(enemy, strafeX, strafeZ, radius);
            moveX += steer.x * spec.speed * 0.68;
            moveZ += steer.z * spec.speed * 0.68;
          }

          // Actively scan for real cover crates so shooters stay anchored behind cover
          if (enemy.coverEvalTimer <= 0 && !enemy.isAssignedFlanker) {
            enemy.coverEvalTimer = 0.55 + Math.random() * 0.35;
            const fresh = this.findTacticalCover(enemy, null);
            if (fresh) {
              enemy.coverPos = fresh.coverPos;
              enemy.peekPos = fresh.peekPos;
              enemy.coverKey = fresh.coverKey;
              enemy.peekSign = fresh.peekSign;
              enemy.aiState = 'seek_cover';
              enemy.stateTimer = 3.0;
            }
          }
        }
      } else if (enemy.type === 'brute') {
        // ==================== PAKET-BRUMMER & MULTI-PHASE BOSS ====================
        desiredYaw = Math.atan2(dirToTargetX, dirToTargetZ);
        const bossSpeedMul =
          enemy.isBoss && enemy.bossPhase === 3
            ? 1.38
            : enemy.isBoss && enemy.bossPhase === 2
            ? 1.15
            : 1.0;
        const bruteSpd = spec.speed * bossSpeedMul;

        if (enemy.aiState === 'seek_cover' && enemy.coverPos && !(enemy.isBoss && enemy.bossPhase === 3)) {
          enemy.stateTimer -= dt;
          const cdx = enemy.coverPos.x - enemy.position.x;
          const cdz = enemy.coverPos.z - enemy.position.z;
          const cDist = Math.hypot(cdx, cdz);
          if (cDist < 0.7 || enemy.stateTimer <= 0) {
            enemy.aiState = 'in_cover';
            enemy.stateTimer = 0.75 + Math.random() * 0.4;
          } else {
            const steer = this.steerWithCorridorAvoidance(enemy, cdx, cdz, radius);
            moveX += steer.x * bruteSpd * 0.95;
            moveZ += steer.z * bruteSpd * 0.95;
          }
        } else if (enemy.aiState === 'in_cover' && !(enemy.isBoss && enemy.bossPhase === 3)) {
          targetCrouch = 0.75;
          enemy.stateTimer -= dt;
          if (enemy.stateTimer <= 0) {
            enemy.aiState = enemy.peekPos ? 'peek_fire' : 'suppress';
            enemy.stateTimer = 1.65;
          }
        } else if (enemy.aiState === 'peek_fire' && !(enemy.isBoss && enemy.bossPhase === 3)) {
          targetPeekLean = enemy.peekSign * 0.7;
          enemy.stateTimer -= dt;
          if (enemy.peekPos) {
            const pdx = enemy.peekPos.x - enemy.position.x;
            const pdz = enemy.peekPos.z - enemy.position.z;
            if (Math.hypot(pdx, pdz) > 0.35) {
              const steer = this.steerWithCorridorAvoidance(enemy, pdx, pdz, radius);
              moveX += steer.x * bruteSpd * 0.88;
              moveZ += steer.z * bruteSpd * 0.88;
            }
          }
          if (enemy.stateTimer <= 0) {
            enemy.aiState = 'suppress';
          }
        } else if (canSeePlayer && distPlayer < (enemy.isBoss && enemy.bossPhase === 3 ? 4.4 : 6.8)) {
          enemy.aiState = 'retreat';
          const steer = this.steerWithCorridorAvoidance(
            enemy,
            -dirToPlayerX + -dirToPlayerZ * 0.35 * enemy.strafeSign,
            -dirToPlayerZ + dirToPlayerX * 0.35 * enemy.strafeSign,
            radius
          );
          moveX += steer.x * bruteSpd * 0.86;
          moveZ += steer.z * bruteSpd * 0.86;
        } else if (enemy.coverTimer > 0 && canSeePlayer) {
          enemy.aiState = 'cover';
          const strafeX = -dirToPlayerZ * enemy.strafeSign;
          const strafeZ = dirToPlayerX * enemy.strafeSign;
          const steer = this.steerWithCorridorAvoidance(enemy, strafeX, strafeZ, radius);
          moveX += steer.x * bruteSpd * 0.78;
          moveZ += steer.z * bruteSpd * 0.78;
        } else if (!canSeePlayer || distPlayer > spec.attackRange * (enemy.isBoss && enemy.bossPhase === 3 ? 0.56 : 0.86)) {
          enemy.aiState = 'suppress';
          const steer = this.steerWithCorridorAvoidance(enemy, dirToTargetX, dirToTargetZ, radius);
          moveX += steer.x * bruteSpd * 0.88;
          moveZ += steer.z * bruteSpd * 0.88;
        } else {
          enemy.aiState = 'suppress';
          // Non-boss brutes re-anchor to cover instead of walking forward in the open
          if (!enemy.isBoss && enemy.coverEvalTimer <= 0) {
            enemy.coverEvalTimer = 0.9 + Math.random() * 0.5;
            const fresh = this.findTacticalCover(enemy, null);
            if (fresh) {
              enemy.coverPos = fresh.coverPos;
              enemy.peekPos = fresh.peekPos;
              enemy.coverKey = fresh.coverKey;
              enemy.peekSign = fresh.peekSign;
              enemy.aiState = 'seek_cover';
              enemy.stateTimer = 3.0;
            }
          }
        }
      } else {
        // ==================== ORIGAMI-FLITZER (STAGGERED FLANKING ADVANCER) ====================
        desiredYaw = Math.atan2(dirToTargetX, dirToTargetZ);
        const activelyPushing =
          enemy.isAssignedFlanker || enemy.reloadRushTimer > 0 || distPlayer < 4.8;

        if (activelyPushing) {
          enemy.aiState = 'advance';
          if (distTarget > spec.attackRange * 0.76 || !canSeePlayer) {
            let wishX = dirToTargetX;
            let wishZ = dirToTargetZ;

            if (distTarget > 3.4 && enemy.reloadRushTimer <= 0) {
              // Wide flank arc around crates while ranged teammates pin the player down
              enemy.strafePhase += dt * 3.2;
              const flankBias = (0.58 + Math.sin(enemy.strafePhase) * 0.28) * enemy.strafeSign;
              wishX += -dirToTargetZ * flankBias;
              wishZ += dirToTargetX * flankBias;
            }

            const steer = this.steerWithCorridorAvoidance(enemy, wishX, wishZ, radius);
            const rushMul = enemy.reloadRushTimer > 0 ? 1.15 : enemy.role === 'ambush' ? 1.06 : 1.0;
            moveX += steer.x * spec.speed * rushMul;
            moveZ += steer.z * spec.speed * rushMul;
          }
        } else {
          // Secondary Origami holds a wider flanking perimeter (~6–9 m) instead of dogpiling
          enemy.aiState = 'combat';
          enemy.strafePhase += dt * 2.2;
          const lateralX = -dirToTargetZ * enemy.strafeSign;
          const lateralZ = dirToTargetX * enemy.strafeSign;
          const radialPush = distTarget > 8.8 ? 0.55 : distTarget < 6.0 ? -0.45 : 0.05;
          const wishX = lateralX * 0.92 + dirToTargetX * radialPush;
          const wishZ = lateralZ * 0.92 + dirToTargetZ * radialPush;
          const steer = this.steerWithCorridorAvoidance(enemy, wishX, wishZ, radius);
          moveX += steer.x * spec.speed * 0.76;
          moveZ += steer.z * spec.speed * 0.76;
        }
      }

      // Smoothly rotate enemy toward desired facing yaw
      let angleDiff = desiredYaw - enemy.yaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      enemy.yaw += angleDiff * Math.min(1, dt * 9.0);
      enemy.rig.root.rotation.y = enemy.yaw;

      // Apply velocity + knockback with axis-separated AABB collision
      enemy.velocity.x = THREE.MathUtils.damp(enemy.velocity.x, 0, 7, dt);
      enemy.velocity.z = THREE.MathUtils.damp(enemy.velocity.z, 0, 7, dt);

      const stepX = (moveX + enemy.velocity.x) * dt;
      const stepZ = (moveZ + enemy.velocity.z) * dt;

      const nextX = enemy.position.x + stepX;
      if (!this.collidesXZ(nextX, enemy.position.z, radius)) {
        enemy.position.x = THREE.MathUtils.clamp(
          nextX,
          this.worldBounds.minX + 0.8,
          this.worldBounds.maxX - 0.8
        );
      }
      const nextZ = enemy.position.z + stepZ;
      if (!this.collidesXZ(enemy.position.x, nextZ, radius)) {
        enemy.position.z = THREE.MathUtils.clamp(
          nextZ,
          this.worldBounds.minZ + 0.8,
          this.worldBounds.maxZ - 0.8
        );
      }
      enemy.rig.root.position.copy(enemy.position);

      // ==================== 4. Physical Crouch, Peek Lean & Craft-Paper ? / ! Sign ====================
      enemy.crouchFactor = THREE.MathUtils.damp(enemy.crouchFactor, targetCrouch, 10, dt);
      enemy.peekLean = THREE.MathUtils.damp(enemy.peekLean, targetPeekLean, 9, dt);

      const crouchDrop = enemy.type === 'brute' ? 0.34 : 0.46;
      enemy.rig.upperBody.position.y = -enemy.crouchFactor * crouchDrop;
      enemy.rig.upperBody.rotation.x = enemy.crouchFactor * 0.16;
      enemy.rig.upperBody.rotation.z = -enemy.peekLean * 0.14;
      const legScaleY = 1 - enemy.crouchFactor * 0.36;
      enemy.rig.leftLeg.scale.y = legScaleY;
      enemy.rig.rightLeg.scale.y = legScaleY;
      enemy.rig.hpBarGroup.position.y = enemy.rig.baseBarY - enemy.crouchFactor * crouchDrop;

      // Subtle craft-paper detection indicator (? suspicion + fill bar, muted ? search, brief ! alert)
      const marker = enemy.rig.alertMarker;
      marker.position.y = enemy.rig.baseAlertY - enemy.crouchFactor * crouchDrop;
      const inCombatNow = this.isCombatState(enemy.aiState);
      if (blockedByGate) {
        marker.visible = false;
      } else if (enemy.alertFlashTimer > 0) {
        marker.visible = true;
        enemy.rig.alertCard.visible = true;
        enemy.rig.suspicionCard.visible = false;
        enemy.rig.searchCard.visible = false;
        enemy.rig.suspicionBarGroup.visible = false;
        const pop = 1 + Math.max(0, (enemy.alertFlashTimer - 1.35) / 0.3) * 0.35;
        marker.scale.setScalar(pop);
      } else if (!inCombatNow && enemy.awareness >= 0.15) {
        marker.visible = true;
        enemy.rig.alertCard.visible = false;
        enemy.rig.suspicionCard.visible = true;
        enemy.rig.searchCard.visible = false;
        enemy.rig.suspicionBarGroup.visible = true;
        const fill = THREE.MathUtils.clamp((enemy.awareness - 0.15) / 0.85, 0.04, 1);
        enemy.rig.suspicionBarFill.scale.x = fill;
        enemy.rig.suspicionBarFill.position.x = -0.2 * (1 - fill);
        marker.scale.setScalar(1);
      } else if (
        enemy.aiState === 'search' ||
        (enemy.aiState === 'investigate' && enemy.awareness < 0.15)
      ) {
        marker.visible = true;
        enemy.rig.alertCard.visible = false;
        enemy.rig.suspicionCard.visible = false;
        enemy.rig.searchCard.visible = true;
        enemy.rig.suspicionBarGroup.visible = false;
        marker.scale.setScalar(0.95);
      } else {
        marker.visible = false;
      }
      if (marker.visible) {
        marker.lookAt(this.camera.position);
      }

      const moveSpeed = Math.hypot(moveX, moveZ);
      if (moveSpeed > 0.35) {
        const paceScale = enemy.aiState === 'patrol' ? 0.55 : 1.0;
        enemy.walkCycle +=
          dt * (enemy.type === 'origami' ? 13 : enemy.type === 'brute' ? 6.5 : 9.5) * paceScale;
        const swing = Math.sin(enemy.walkCycle);
        enemy.rig.leftLeg.rotation.x = swing * 0.62;
        enemy.rig.rightLeg.rotation.x = -swing * 0.62;
        enemy.rig.leftArm.rotation.x = -swing * 0.5;
        enemy.rig.bodyGroup.position.y = Math.abs(swing) * 0.06;
      } else {
        enemy.rig.leftLeg.rotation.x = THREE.MathUtils.damp(enemy.rig.leftLeg.rotation.x, 0, 10, dt);
        enemy.rig.rightLeg.rotation.x = THREE.MathUtils.damp(enemy.rig.rightLeg.rotation.x, 0, 10, dt);
        enemy.rig.leftArm.rotation.x = THREE.MathUtils.damp(enemy.rig.leftArm.rotation.x, 0, 10, dt);
        enemy.rig.bodyGroup.position.y = THREE.MathUtils.damp(enemy.rig.bodyGroup.position.y, 0, 10, dt);
      }

      if (enemy.throwAnimTimer > 0) {
        enemy.rig.rightArm.rotation.x = -2.15 * (enemy.throwAnimTimer / 0.45);
      } else if (spec.ranged) {
        const aiming =
          enemy.aiState === 'peek_fire' ||
          enemy.aiState === 'suppress' ||
          enemy.burstRemaining > 0 ||
          enemy.reloadRushTimer > 0;
        const targetArmX = aiming ? -0.34 : -0.1;
        enemy.rig.rightArm.rotation.x = THREE.MathUtils.damp(
          enemy.rig.rightArm.rotation.x,
          targetArmX,
          12,
          dt
        );
      } else if (moveSpeed > 0.35) {
        enemy.rig.rightArm.rotation.x = Math.sin(enemy.walkCycle) * 0.5;
      } else {
        enemy.rig.rightArm.rotation.x = THREE.MathUtils.damp(enemy.rig.rightArm.rotation.x, 0, 10, dt);
      }

      // ==================== 5. Attack Logic (Bursts, Paper-Bombs, Melee) ====================
      enemy.attackTimer -= dt;
      enemy.burstCooldown -= dt;

      if (!this.isCombatState(enemy.aiState) || blockedByGate) continue;

      const scaledDmg = Math.max(1, Math.round(spec.damage * this.challengeProfile.enemyDamageMul));
      const fireRateMul = this.challengeProfile.enemyFireRateMul;

      if (enemy.type === 'runner') {
        // Active 2-3 shot rubber-band dart burst
        if (enemy.burstRemaining > 0 && enemy.burstCooldown <= 0) {
          if (canSeePlayer && distPlayer <= spec.attackRange + 2) {
            this.fireEnemyRubberBolt(enemy, scaledDmg);
            enemy.burstRemaining -= 1;
            enemy.burstCooldown = 0.155 / Math.sqrt(fireRateMul);
            enemy.attackTimer = spec.attackCooldown / fireRateMul;
          } else {
            enemy.burstRemaining = 0;
          }
        } else if (
          enemy.burstRemaining <= 0 &&
          enemy.attackTimer <= 0 &&
          enemy.aiState !== 'in_cover' &&
          enemy.aiState !== 'seek_cover' &&
          enemy.aiState !== 'investigate' &&
          canSeePlayer &&
          distPlayer <= spec.attackRange
        ) {
          enemy.burstRemaining = enemy.reloadRushTimer > 0 ? 3 : 2 + (Math.random() < 0.45 ? 1 : 0);
          enemy.burstCooldown = 0;
        }
      } else if (enemy.type === 'brute') {
        // Anti-cover lobbed Knall-Papierknäuel when player camps, hides, or Boss is in Phase 3 Raserei
        const grenadeCd = this.roomGrenadeCooldown.get(enemy.roomId) ?? 0;
        const bossPhase3Lob = enemy.isBoss && enemy.bossPhase === 3 && distPlayer >= 4.4;
        const campThreshold = this.challengeProfile.grenadeCdMul < 0.8 ? 1.55 : 2.2;
        const playerHoldingCover =
          bossPhase3Lob ||
          this.playerCampTimer >= campThreshold ||
          (!canSeePlayer && enemy.losLostTimer >= 1.1 && enemy.losLostTimer <= 6.5);

        if (
          grenadeCd <= 0 &&
          playerHoldingCover &&
          enemy.attackTimer <= 0.45 &&
          distPlayer >= 4.4 &&
          distPlayer <= 21.0 &&
          enemy.aiState !== 'in_cover'
        ) {
          this.throwEnemyPaperBomb(enemy, canSeePlayer);
        } else if (
          enemy.attackTimer <= 0 &&
          enemy.aiState !== 'in_cover' &&
          enemy.aiState !== 'investigate' &&
          distPlayer <= spec.attackRange
        ) {
          if (canSeePlayer) {
            if (enemy.isBoss) {
              if (enemy.bossPhase === 3) {
                // Phase 3 Zerknitter-Raserei: Wide 5-ball fan volley!
                const angles = [-0.24, -0.12, 0, 0.12, 0.24];
                for (const a of angles) {
                  this.fireEnemyPaperBall(enemy, scaledDmg, a);
                }
                enemy.attackTimer = 1.28 / fireRateMul;
              } else if (enemy.bossPhase === 2) {
                // Phase 2 Verstärkungs-Alarm: Faster 3-ball volley
                this.fireEnemyPaperBall(enemy, scaledDmg, -0.15);
                this.fireEnemyPaperBall(enemy, scaledDmg, 0);
                this.fireEnemyPaperBall(enemy, scaledDmg, 0.15);
                enemy.attackTimer = 1.38 / fireRateMul;
              } else {
                // Phase 1 Paketband-Panzerung: Steady 3-ball volley
                this.fireEnemyPaperBall(enemy, scaledDmg, -0.14);
                this.fireEnemyPaperBall(enemy, scaledDmg, 0);
                this.fireEnemyPaperBall(enemy, scaledDmg, 0.14);
                enemy.attackTimer = 1.65 / fireRateMul;
              }
            } else {
              this.fireEnemyPaperBall(enemy, scaledDmg, 0);
              enemy.attackTimer = spec.attackCooldown / fireRateMul;
            }
            enemy.strafeSign = Math.random() > 0.5 ? 1 : -1;
            enemy.coverTimer = 0.9;
          } else {
            enemy.attackTimer = 0.25;
          }
        }
      } else if (
        enemy.aiState !== 'investigate' &&
        enemy.attackTimer <= 0 &&
        distPlayer <= spec.attackRange
      ) {
        enemy.rig.leftArm.rotation.x = -1.25;
        enemy.rig.rightArm.rotation.x = -1.25;
        this.applyPlayerDamage(scaledDmg);
        enemy.attackTimer = spec.attackCooldown / fireRateMul;
      }
    }
  }

  private getEffectivePeekFactor(): number {
    return Math.max(Math.abs(this.leanAmount), this.activeCover ? this.coverPeekAmount : 0);
  }

  private getCurrentEyeHeight(): number {
    const baseEye = THREE.MathUtils.lerp(PLAYER_EYE_HEIGHT, PLAYER_CROUCH_EYE_HEIGHT, this.crouchAmount);
    if (!this.activeCover || this.coverStanceAmount <= 0.005) {
      return baseEye;
    }
    const peekEase = 1 - (1 - this.coverPeekAmount) * (1 - this.coverPeekAmount);
    let coverEye: number;
    if (this.activeCover.isLowCover) {
      // Comfortably hidden below cover rim when tucked, rising cleanly above rim when peeking
      const tuckedEye = THREE.MathUtils.clamp(this.activeCover.coverTopY - 0.24, 0.84, 1.18);
      const peekEye = Math.max(PLAYER_EYE_HEIGHT, Math.min(this.activeCover.coverTopY + 0.34, 1.92));
      coverEye = THREE.MathUtils.lerp(tuckedEye, peekEye, peekEase);
    } else {
      const tuckedEye = 1.32;
      const peekEye = PLAYER_EYE_HEIGHT - 0.02;
      coverEye = THREE.MathUtils.lerp(tuckedEye, peekEye, peekEase);
    }
    // Slight kinetic crouch-slide dip while dashing into cover
    const slideDip = this.coverTransitioning ? -0.22 * this.coverDashFovKick : 0;
    return THREE.MathUtils.lerp(baseEye, coverEye, this.coverStanceAmount) + slideDip;
  }

  private getCurrentPlayerHeight(): number {
    let effCrouch = this.crouchAmount;
    if (this.activeCover && this.activeCover.isLowCover) {
      const coverDuck = (1 - this.coverPeekAmount) * this.coverStanceAmount;
      effCrouch = Math.max(effCrouch, coverDuck);
    }
    let h = THREE.MathUtils.lerp(PLAYER_HEIGHT, PLAYER_CROUCH_HEIGHT, effCrouch);
    // Keep tucked player hitbox strictly below low-cover rim (e.g. 1.16m tape rolls) so skimming shots never clip through
    if (this.activeCover && this.activeCover.isLowCover && this.coverPeekAmount < 0.22) {
      const safeCap = Math.max(0.95, this.activeCover.coverTopY - 0.08);
      h = Math.min(h, safeCap);
    }
    return h;
  }

  private hasLineOfSightBetween(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): boolean {
    _losA.set(ax, ay, az);
    _losB.set(bx, by, bz);
    const dist = _losA.distanceTo(_losB);
    if (dist < 0.15) return true;
    _losDir.copy(_losB).sub(_losA).normalize();
    this.raycaster.set(_losA, _losDir);
    this.raycaster.near = 0.12;
    this.raycaster.far = dist;
    const hits = this.raycaster.intersectObjects(this.activeEnvMeshes, false);
    return hits.length === 0;
  }

  private isPlayerTorsoHiddenFrom(x: number, y: number, z: number): boolean {
    const torsoY = this.playerPos.y + this.getCurrentPlayerHeight() * 0.54;
    return !this.hasLineOfSightBetween(x, y, z, this.playerPos.x, torsoY, this.playerPos.z);
  }

  private hasLineOfSightFromPoint(x: number, y: number, z: number): boolean {
    const headX = this.playerPos.x + this.leanOffsetWorld.x;
    const headY = this.playerPos.y + this.getCurrentEyeHeight() * 0.9 + this.leanOffsetWorld.y;
    const headZ = this.playerPos.z + this.leanOffsetWorld.z;
    if (this.hasLineOfSightBetween(x, y, z, headX, headY, headZ)) {
      return true;
    }
    if (this.getEffectivePeekFactor() > 0.12) {
      return this.hasLineOfSightBetween(
        x,
        y,
        z,
        this.playerPos.x,
        this.playerPos.y + this.getCurrentEyeHeight() * 0.68,
        this.playerPos.z
      );
    }
    return false;
  }

  private fireEnemyRubberBolt(enemy: ActiveEnemy, damage: number): void {
    // Muzzle offset at the miniature cardboard blaster on right arm
    const rightX = Math.cos(enemy.yaw);
    const rightZ = -Math.sin(enemy.yaw);
    const fwdX = Math.sin(enemy.yaw);
    const fwdZ = Math.cos(enemy.yaw);

    const start = new THREE.Vector3(
      enemy.position.x + rightX * 0.36 + fwdX * 0.52,
      enemy.position.y + 1.28 - enemy.crouchFactor * 0.38,
      enemy.position.z + rightZ * 0.36 + fwdZ * 0.52
    );
    const projSpeed = 25.5 * this.challengeProfile.enemyProjSpeedMul;
    const dist = start.distanceTo(this.playerPos);
    const leadT = Math.min(0.65, dist / projSpeed) * this.challengeProfile.leadAimFactor;

    // When the player leans or peeks out of cover, only a narrow head/shoulder profile is exposed
    const absPeek = this.getEffectivePeekFactor();
    const isCoverPeeking =
      absPeek > 0.3 && this.isPlayerTorsoHiddenFrom(start.x, start.y, start.z);
    const aimOffsetScale = isCoverPeeking ? 1.0 : absPeek > 0.12 ? 0.55 : 0;

    const target = new THREE.Vector3(
      this.playerPos.x + this.leanOffsetWorld.x * aimOffsetScale + this.playerVel.x * leadT,
      this.playerPos.y +
        this.getCurrentEyeHeight() -
        (isCoverPeeking ? 0.04 : 0.12) +
        this.leanOffsetWorld.y * aimOffsetScale,
      this.playerPos.z + this.leanOffsetWorld.z * aimOffsetScale + this.playerVel.z * leadT
    );
    const dir = target.sub(start).normalize();
    // Significantly higher scatter against a peeking silhouette behind cover -> lower enemy hit chance
    const baseScatter = Math.max(0.02, 0.055 * (1 - this.challengeProfile.leadAimFactor * 0.5));
    const leanScatterMul = isCoverPeeking ? 2.05 : absPeek > 0.3 ? 1.35 : 1.0;
    const scatter = baseScatter * leanScatterMul;
    dir.x += (Math.random() - 0.5) * scatter;
    dir.y += (Math.random() - 0.5) * (scatter * 0.72);
    dir.z += (Math.random() - 0.5) * scatter;
    dir.normalize();

    const bolt = new THREE.Mesh(this.enemyDartGeo, this.materials.packingTapeYellow);
    bolt.position.copy(start);
    bolt.lookAt(start.x + dir.x, start.y + dir.y, start.z + dir.z);
    this.scene.add(bolt);

    this.sound.playEnemyBlaster();
    this.notifyAlliesOfEnemyGunfire(enemy);

    this.enemyProjectiles.push({
      kind: 'dart',
      mesh: bolt,
      position: start,
      velocity: dir.multiplyScalar(projSpeed),
      damage,
      life: 1.9,
    });
  }

  private fireEnemyPaperBall(enemy: ActiveEnemy, damage: number, yawSpread = 0): void {
    const start = new THREE.Vector3(
      enemy.position.x,
      enemy.position.y + (enemy.isBoss ? 1.85 : 1.48) - enemy.crouchFactor * 0.28,
      enemy.position.z
    );
    const projSpeed = (enemy.isBoss ? 16.0 : 14.5) * this.challengeProfile.enemyProjSpeedMul;
    const dist = start.distanceTo(this.playerPos);
    const leadT = Math.min(0.7, dist / projSpeed) * this.challengeProfile.leadAimFactor * 0.78;

    const absPeek = this.getEffectivePeekFactor();
    const isCoverPeeking =
      absPeek > 0.3 && this.isPlayerTorsoHiddenFrom(start.x, start.y, start.z);
    const aimOffsetScale = isCoverPeeking ? 1.0 : absPeek > 0.12 ? 0.55 : 0;

    const target = new THREE.Vector3(
      this.playerPos.x + this.leanOffsetWorld.x * aimOffsetScale + this.playerVel.x * leadT,
      this.playerPos.y +
        this.getCurrentEyeHeight() -
        (isCoverPeeking ? 0.04 : 0.12) +
        this.leanOffsetWorld.y * aimOffsetScale,
      this.playerPos.z + this.leanOffsetWorld.z * aimOffsetScale + this.playerVel.z * leadT
    );
    const dir = target.sub(start).normalize();
    if (absPeek > 0.3) {
      const peekScatter = isCoverPeeking ? 0.095 : 0.04;
      dir.x += (Math.random() - 0.5) * peekScatter;
      dir.y += (Math.random() - 0.5) * (peekScatter * 0.65);
      dir.z += (Math.random() - 0.5) * peekScatter;
      dir.normalize();
    }
    if (yawSpread !== 0) {
      dir.applyAxisAngle(_up, yawSpread).normalize();
    }

    const ball = new THREE.Mesh(this.paperBallGeo, this.materials.newspaper);
    ball.position.copy(start);
    if (enemy.isBoss) ball.scale.setScalar(1.22);
    ball.castShadow = true;
    this.scene.add(ball);

    this.notifyAlliesOfEnemyGunfire(enemy);

    this.enemyProjectiles.push({
      kind: 'paperball',
      mesh: ball,
      position: start,
      velocity: dir.multiplyScalar(projSpeed),
      damage,
      life: 3.4,
    });
  }

  private throwEnemyPaperBomb(enemy: ActiveEnemy, canSeePlayer: boolean): void {
    const start = new THREE.Vector3(
      enemy.position.x,
      enemy.position.y + (enemy.isBoss ? 2.15 : 1.78),
      enemy.position.z
    );
    const aimBase = canSeePlayer ? this.playerPos : enemy.lastKnownPlayerPos;
    const targetX = aimBase.x + (Math.random() - 0.5) * 0.9;
    const targetZ = aimBase.z + (Math.random() - 0.5) * 0.9;

    const horizDist = Math.hypot(targetX - start.x, targetZ - start.z);
    const flightTime = THREE.MathUtils.clamp(horizDist / 9.2, 0.78, 1.38);
    const bombGravity = 18;

    const vx = (targetX - start.x) / flightTime;
    const vz = (targetZ - start.z) / flightTime;
    // High parabolic lob over 1.2m–2.6m crates while staying cleanly under 5m workshop ceiling
    const vy = THREE.MathUtils.clamp(
      (0.24 - start.y + 0.5 * bombGravity * flightTime * flightTime) / flightTime,
      4.5,
      10.4
    );

    const mesh = createPaperBombModel(this.materials);
    mesh.position.copy(start);
    this.scene.add(mesh);

    const bombDamage = Math.round(
      (enemy.isBoss ? 32 : 26) * this.challengeProfile.enemyDamageMul
    );

    this.paperBombs.push({
      mesh,
      position: start,
      velocity: new THREE.Vector3(vx, vy, vz),
      rotSpeed: new THREE.Vector3(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      ),
      fuse: flightTime + 0.62,
      bounces: 0,
      damage: bombDamage,
      radius: 3.9,
    });

    // Silent throw (zero warning sound or UI icon)
    enemy.throwAnimTimer = 0.45;
    enemy.attackTimer = 1.2;
    const baseCd = enemy.isBoss ? (enemy.bossPhase === 3 ? 3.5 : 5.4) : 7.4;
    this.roomGrenadeCooldown.set(enemy.roomId, baseCd * this.challengeProfile.grenadeCdMul);
  }

  private updatePaperBombs(dt: number): void {
    const bombGravity = 18;
    for (let i = this.paperBombs.length - 1; i >= 0; i--) {
      const b = this.paperBombs[i];
      b.fuse -= dt;
      b.velocity.y -= bombGravity * dt;

      const nextX = b.position.x + b.velocity.x * dt;
      if (this.pointHitsCollider(nextX, b.position.y, b.position.z)) {
        b.velocity.x *= -0.45;
        b.velocity.z *= 0.75;
        if (b.bounces < 3) {
          b.bounces++;
          this.sound.playPaperBounce();
        }
      } else {
        b.position.x = nextX;
      }

      const nextZ = b.position.z + b.velocity.z * dt;
      if (this.pointHitsCollider(b.position.x, b.position.y, nextZ)) {
        b.velocity.z *= -0.45;
        b.velocity.x *= 0.75;
        if (b.bounces < 3) {
          b.bounces++;
          this.sound.playPaperBounce();
        }
      } else {
        b.position.z = nextZ;
      }

      const nextY = b.position.y + b.velocity.y * dt;
      if (nextY <= 0.25) {
        b.position.y = 0.25;
        if (Math.abs(b.velocity.y) > 1.2) {
          b.velocity.y = -b.velocity.y * 0.42;
          b.velocity.x *= 0.62;
          b.velocity.z *= 0.62;
          b.bounces++;
          this.sound.playPaperBounce();
        } else {
          b.velocity.y = 0;
          b.velocity.x *= 0.85;
          b.velocity.z *= 0.85;
        }
      } else if (this.pointHitsCollider(b.position.x, nextY, b.position.z)) {
        b.velocity.y = -b.velocity.y * 0.35;
        b.velocity.x *= 0.7;
        b.velocity.z *= 0.7;
      } else {
        b.position.y = nextY;
      }

      b.mesh.position.copy(b.position);
      b.mesh.rotation.x += b.rotSpeed.x * dt;
      b.mesh.rotation.y += b.rotSpeed.y * dt;
      b.mesh.rotation.z += b.rotSpeed.z * dt;

      if (b.fuse <= 0) {
        this.detonatePaperBomb(b);
        this.scene.remove(b.mesh);
        this.paperBombs.splice(i, 1);
      }
    }
  }

  private detonatePaperBomb(bomb: PaperBomb): void {
    this.spawnScrapBurst(bomb.position, _up, 24, true);
    this.sound.playPaperBombExplode();

    // Knall-Papierknäuel blasts tear apart nearby cardboard cover crates!
    const crateBlastR = bomb.radius * 1.2;
    for (let i = 0; i < this.destructibleCrates.length; i++) {
      const crate = this.destructibleCrates[i];
      if (crate.destroyed) continue;
      const cd = Math.hypot(
        crate.center.x - bomb.position.x,
        crate.center.z - bomb.position.z
      );
      if (cd < crateBlastR + Math.max(crate.size.x, crate.size.z) * 0.45) {
        const blastFalloff = Math.max(0.35, 1 - cd / (crateBlastR + 1.4));
        this.damageCrate(crate.id, Math.round(145 * blastFalloff), crate.center, _up, true);
      }
    }

    const dx = this.playerPos.x - bomb.position.x;
    const dz = this.playerPos.z - bomb.position.z;
    const dy = this.playerPos.y + this.getCurrentPlayerHeight() * 0.5 - bomb.position.y;
    const dist = Math.hypot(dx, dy, dz);

    if (dist < bomb.radius * 2.2) {
      const shakePower = (1 - dist / (bomb.radius * 2.2)) * 0.24;
      this.cameraShake = Math.max(this.cameraShake, shakePower);
    }

    if (dist < bomb.radius) {
      const falloff = 1 - (dist / bomb.radius) * 0.72;
      const directSight = this.hasLineOfSightFromPoint(
        bomb.position.x,
        bomb.position.y + 0.15,
        bomb.position.z
      );
      const shieldMul = directSight ? 1.0 : 0.48;
      const dmg = Math.max(4, Math.round(bomb.damage * falloff * shieldMul));
      this.applyPlayerDamage(dmg);
    }
  }

  private updateEnemyProjectiles(dt: number): void {
    const playerH = this.getCurrentPlayerHeight();
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);
      if (p.kind === 'paperball') {
        p.mesh.rotation.x += dt * 7;
        p.mesh.rotation.y += dt * 5;
      }

      const absPeek = this.getEffectivePeekFactor();
      const baseBodyRadius = p.kind === 'dart' ? 0.5 : 0.56;
      // When leaning or peeking from cover, torso stays tighter behind cover while exposed head has a narrow silhouette
      const bodyHitRadius = baseBodyRadius * THREE.MathUtils.lerp(1.0, 0.74, absPeek);
      const dx = p.position.x - this.playerPos.x;
      const dz = p.position.z - this.playerPos.z;
      const dy = p.position.y - (this.playerPos.y + playerH * 0.46);
      let hitPlayer =
        dx * dx + dz * dz < bodyHitRadius * bodyHitRadius && Math.abs(dy) < playerH * 0.46;

      if (!hitPlayer && absPeek > 0.2) {
        const headX = this.playerPos.x + this.leanOffsetWorld.x;
        const headY = this.playerPos.y + this.getCurrentEyeHeight() + this.leanOffsetWorld.y - 0.08;
        const headZ = this.playerPos.z + this.leanOffsetWorld.z;
        const hdx = p.position.x - headX;
        const hdz = p.position.z - headZ;
        const hdy = p.position.y - headY;
        const peekRadius = p.kind === 'dart' ? 0.25 : 0.3;
        hitPlayer =
          hdx * hdx + hdz * hdz < peekRadius * peekRadius && Math.abs(hdy) < 0.27;
      }

      if (hitPlayer) {
        this.applyPlayerDamage(p.damage);
        this.spawnScrapBurst(p.position, _up, p.kind === 'dart' ? 3 : 6, false);
        this.scene.remove(p.mesh);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      const hitBox = this.pointHitsCollider(p.position.x, p.position.y, p.position.z);
      if (p.life <= 0 || hitBox || p.position.y <= 0.12) {
        if (hitBox) {
          const hitCrate = this.findDestructibleCrateAtPoint(
            p.position.x,
            p.position.y,
            p.position.z
          );
          if (hitCrate) {
            const crateDmg = p.kind === 'paperball' ? Math.round(p.damage * 1.45) : Math.round(p.damage * 1.15);
            this.damageCrate(hitCrate.id, crateDmg, p.position, _up, true);
          }
        }
        this.spawnScrapBurst(p.position, _up, p.kind === 'dart' ? 2 : 4, false);
        this.scene.remove(p.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  private applyPlayerDamage(amount: number): void {
    if (this.phase !== 'playing') return;
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = 1.0;
    this.cameraShake = 0.14;
    this.sound.playPlayerDamage();
    this.hudDirty = true;

    if (this.hp <= 0) {
      this.triggerRunEnd(false);
    }
  }

  private triggerRunEnd(victory: boolean): void {
    if (victory) {
      // Auto-collect any remaining 3D Papp-Taler coins on the floor when clearing the mission
      if (this.coins.length > 0) {
        let swept = 0;
        for (const coin of this.coins) {
          swept += coin.value;
          this.scene.remove(coin.mesh);
        }
        this.coins = [];
        if (swept > 0) {
          this.addRunCurrency('drops', swept);
        }
      }

      // Speed & survival score bonus
      const timeBonus = Math.max(200, Math.round(1400 - this.elapsedTime * 5));
      const hpBonus = Math.round(this.hp * 6);
      this.score += 500 + timeBonus + hpBonus;

      // Mission victory Papp-Taler completion bonus scaled by level length
      const completionTaler =
        this.levelSize === 'long' ? 340 : this.levelSize === 'short' ? 130 : 210;
      this.addRunCurrency('completionBonus', completionTaler);
      this.sound.playVictory();
    }

    this.phase = victory ? 'victory' : 'gameover';
    this.mouseDown = false;
    this.aimDownSights = false;
    this.adsAmount = 0;
    this.crouchToggled = false;
    this.isCrouching = false;
    this.crouchAmount = 0;
    this.leanAmount = 0;
    this.leanOffsetWorld.set(0, 0, 0);
    this.resetCoverState();
    this.setCameraFov(BASE_FOV);
    this.keys = {};
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    const accuracy =
      this.shotsFired > 0 ? Math.round((this.shotsHit / this.shotsFired) * 100) : 0;

    const totalMain = Math.max(1, this.mainCombatRoomIds.length);
    const earningsSnapshot: RunEarnings = { ...this.runEarnings };
    // Zero out pending runEarnings now that onRunEnd credits them to the active save slot
    this.runEarnings = {
      drops: 0,
      sectorBonuses: 0,
      sideRoomBonuses: 0,
      headshotBonuses: 0,
      completionBonus: 0,
      challengeBonus: 0,
      challengeMultiplier: this.challengeProfile.currencyMultiplier,
      total: 0,
    };

    this.callbacks.onRunEnd({
      victory,
      score: this.score,
      seed: this.levelSeed,
      size: this.levelSize,
      challenge: {
        tier: this.challengeProfile.config.tier,
        modifiers: [...this.challengeProfile.config.modifiers],
      },
      currencyMultiplier: this.challengeProfile.currencyMultiplier,
      sector: Math.min(totalMain, Math.max(1, this.highestMainStep)),
      totalSectors: totalMain,
      elapsedTime: this.elapsedTime,
      kills: this.kills,
      headshots: this.headshots,
      accuracy,
      earnings: earningsSnapshot,
    });
    this.emitHud();
  }

  // ==================== Pickups & Visual Effects ====================

  private spawnPickupAt(kind: 'medkit' | 'ammo', x: number, z: number): void {
    const mesh = createPickupModel(kind, this.materials);
    const pos = new THREE.Vector3(
      THREE.MathUtils.clamp(x, this.worldBounds.minX + 1.4, this.worldBounds.maxX - 1.4),
      0.52,
      THREE.MathUtils.clamp(z, this.worldBounds.minZ + 1.4, this.worldBounds.maxZ - 1.4)
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.pickups.push({
      kind,
      mesh,
      position: pos,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private addRunCurrency(
    bucket: 'drops' | 'sectorBonuses' | 'sideRoomBonuses' | 'headshotBonuses' | 'completionBonus',
    amount: number,
    toastLabel?: string
  ): void {
    if (amount <= 0) return;
    this.runEarnings[bucket] += amount;
    const baseTotal =
      this.runEarnings.drops +
      this.runEarnings.sectorBonuses +
      this.runEarnings.sideRoomBonuses +
      this.runEarnings.headshotBonuses +
      this.runEarnings.completionBonus;
    const mult = this.challengeProfile.currencyMultiplier;
    this.runEarnings.challengeMultiplier = mult;
    this.runEarnings.challengeBonus = Math.round(baseTotal * Math.max(0, mult - 1));
    this.runEarnings.total = baseTotal + this.runEarnings.challengeBonus;
    if (toastLabel) {
      this.currencyToast = toastLabel;
      this.currencyToastTimer = 2.4;
    }
    this.hudDirty = true;
  }

  private spawnEnemyCoinDrops(enemy: ActiveEnemy): void {
    let totalValue: number;
    let coinCount: number;
    let isLargeCoin = false;

    if (enemy.isBoss) {
      totalValue = 140;
      coinCount = 7;
      isLargeCoin = true;
    } else if (enemy.type === 'brute') {
      totalValue = 30 + Math.floor(Math.random() * 13); // 30..42
      coinCount = 3;
      isLargeCoin = true;
    } else if (enemy.type === 'origami') {
      totalValue = 15 + Math.floor(Math.random() * 8); // 15..22
      coinCount = 2;
    } else {
      totalValue = 12 + Math.floor(Math.random() * 7); // 12..18
      coinCount = Math.random() < 0.5 ? 1 : 2;
    }

    const baseVal = Math.floor(totalValue / coinCount);
    const remainder = totalValue - baseVal * coinCount;

    for (let i = 0; i < coinCount; i++) {
      const value = baseVal + (i === 0 ? remainder : 0);
      const mesh = createCoinPickupModel(this.materials, isLargeCoin);
      const pos = new THREE.Vector3(
        THREE.MathUtils.clamp(
          enemy.position.x + (Math.random() - 0.5) * 0.4,
          this.worldBounds.minX + 0.9,
          this.worldBounds.maxX - 0.9
        ),
        0.95 + Math.random() * 0.25,
        THREE.MathUtils.clamp(
          enemy.position.z + (Math.random() - 0.5) * 0.4,
          this.worldBounds.minZ + 0.9,
          this.worldBounds.maxZ - 0.9
        )
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const angle = (i / coinCount) * Math.PI * 2 + Math.random() * 0.9;
      const speed = (enemy.isBoss ? 2.6 : 1.5) + Math.random() * 1.4;
      this.coins.push({
        mesh,
        position: pos,
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          3.4 + Math.random() * 1.6,
          Math.sin(angle) * speed
        ),
        value,
        bobPhase: Math.random() * Math.PI * 2,
        age: 0,
        settled: false,
      });
    }
  }

  private updateCoins(dt: number): void {
    const magnetDistSq = 2.75 * 2.75;
    const collectDistSq = 1.15 * 1.15;

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      coin.age += dt;
      coin.bobPhase += dt * 4.2;

      const dx = this.playerPos.x - coin.position.x;
      const dz = this.playerPos.z - coin.position.z;
      const distSq = dx * dx + dz * dz;

      if (coin.age > 0.22 && distSq < magnetDistSq) {
        const dist = Math.max(0.05, Math.sqrt(distSq));
        const pullSpeed = THREE.MathUtils.lerp(13.5, 5.5, dist / 2.75);
        coin.position.x += (dx / dist) * pullSpeed * dt;
        coin.position.z += (dz / dist) * pullSpeed * dt;
        const targetY = this.playerPos.y + 0.9;
        coin.position.y = THREE.MathUtils.damp(coin.position.y, targetY, 10, dt);
        coin.mesh.position.copy(coin.position);
        coin.mesh.rotation.y += dt * 7.5;
      } else if (!coin.settled) {
        coin.velocity.y -= 15.5 * dt;
        const nextX = coin.position.x + coin.velocity.x * dt;
        const nextZ = coin.position.z + coin.velocity.z * dt;
        if (!this.collidesXZ(nextX, coin.position.z, 0.24)) {
          coin.position.x = nextX;
        } else {
          coin.velocity.x *= -0.4;
        }
        if (!this.collidesXZ(coin.position.x, nextZ, 0.24)) {
          coin.position.z = nextZ;
        } else {
          coin.velocity.z *= -0.4;
        }
        coin.position.y += coin.velocity.y * dt;
        if (coin.position.y <= 0.34) {
          coin.position.y = 0.34;
          if (Math.abs(coin.velocity.y) > 1.2) {
            coin.velocity.y *= -0.42;
            coin.velocity.x *= 0.62;
            coin.velocity.z *= 0.62;
          } else {
            coin.velocity.set(0, 0, 0);
            coin.settled = true;
          }
        }
        coin.mesh.position.copy(coin.position);
        coin.mesh.rotation.y += dt * 4.5;
      } else {
        coin.mesh.position.set(
          coin.position.x,
          0.38 + Math.sin(coin.bobPhase) * 0.075,
          coin.position.z
        );
        coin.mesh.rotation.y += dt * 2.8;
      }

      if (coin.age > 0.16 && distSq < collectDistSq) {
        this.addRunCurrency('drops', coin.value, `+${coin.value} Papp-Taler`);
        this.sound.playCoinPickup();
        this.scene.remove(coin.mesh);
        this.coins.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.bobPhase += dt * 3.0;
      item.mesh.rotation.y += dt * 1.8;
      item.mesh.position.y = 0.52 + Math.sin(item.bobPhase) * 0.1;

      const dx = item.position.x - this.playerPos.x;
      const dz = item.position.z - this.playerPos.z;
      if (dx * dx + dz * dz < 1.38 * 1.38) {
        if (item.kind === 'medkit') {
          if (this.hp < this.maxHp) {
            const healAmt = this.challengeProfile.medkitHealAmount;
            this.hp = Math.min(this.maxHp, this.hp + healAmt);
            this.showNotice(`+${healAmt} Lebenspunkte (Klebeband-Pflaster)`);
            this.sound.playPickup();
            this.scene.remove(item.mesh);
            this.pickups.splice(i, 1);
            this.hudDirty = true;
          }
        } else {
          this.unlockedSlots.forEach((id) => {
            const spec = this.weaponSpecs[id];
            if (spec.maxReserve !== -1) {
              const add = Math.max(spec.magSize, Math.round(spec.maxReserve * 0.48));
              this.ammo[id].reserve = Math.min(spec.maxReserve, this.ammo[id].reserve + add);
            }
          });
          this.showNotice(
            this.unlockedSlots.length > 1
              ? 'Munition für alle freigeschalteten Waffen aufgefüllt'
              : 'Munition nachgefüllt'
          );
          this.sound.playPickup();
          this.scene.remove(item.mesh);
          this.pickups.splice(i, 1);
          this.hudDirty = true;
        }
      }
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.scale.set(1, dist, 1);
    mesh.position.copy(start).lerp(end, 0.5);
    _vecC.copy(end).sub(start).normalize();
    mesh.quaternion.setFromUnitVectors(_up, _vecC);
    this.scene.add(mesh);

    this.tracers.push({ mesh, life: 0.065, maxLife: 0.065 });
  }

  private spawnScrapBurst(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    count: number,
    energetic: boolean
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.maxLife = energetic ? 0.65 + Math.random() * 0.4 : 0.35 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.mesh.position.copy(origin);
      p.mesh.scale.setScalar(energetic ? 0.9 + Math.random() * 0.9 : 0.65 + Math.random() * 0.5);
      p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.mesh.visible = true;

      const power = energetic ? 4.5 + Math.random() * 4.5 : 2.2 + Math.random() * 2.5;
      p.velocity.set(
        (normal.x + (Math.random() - 0.5) * 1.8) * power,
        (Math.abs(normal.y) + 0.6 + Math.random() * 1.1) * power * 0.75,
        (normal.z + (Math.random() - 0.5) * 1.8) * power
      );
      p.rotSpeed.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
      spawned++;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      const mat = t.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (t.life / t.maxLife) * 0.85);
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.velocity.y -= 16 * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.velocity.y *= -0.35;
        p.velocity.x *= 0.65;
        p.velocity.z *= 0.65;
      }
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
    }
  }

  private showNotice(text: string): void {
    this.noticeText = text;
    this.noticeTimer = 2.6;
    this.hudDirty = true;
  }

  // ==================== Player Movement & AABB Physics ====================

  private setCameraFov(fov: number): void {
    if (Math.abs(fov - this.currentFov) > 0.03) {
      this.currentFov = fov;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private getTargetAdsFov(): number {
    const bp = this.weaponLoadout[this.activeWeapon];
    const spec = this.weaponSpecs[this.activeWeapon];
    if (bp?.sight === 'tp_scope' || bp?.barrel === 'sniper_telescope') {
      return 38;
    }
    if (bp?.sight === 'cardboard_reflex' || bp?.sight === 'marker_laser') {
      return 50;
    }
    if (spec.pellets > 1) {
      return 60;
    }
    return 54;
  }

  // ==================== F-Key Cover-Shooter System ====================

  private createCoverBadgeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    // Hand-cut DIY shield sticker with warm packing-tape fill and bold ink border
    const drawShield = (scale: number) => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.moveTo(0, -52);
      ctx.lineTo(44, -36);
      ctx.lineTo(38, 14);
      ctx.lineTo(0, 52);
      ctx.lineTo(-38, 14);
      ctx.lineTo(-44, -36);
      ctx.closePath();
      ctx.restore();
    };

    drawShield(1.0);
    ctx.fillStyle = '#2A1D12';
    ctx.fill();

    drawShield(0.88);
    ctx.fillStyle = '#F6EFE0';
    ctx.fill();

    drawShield(0.74);
    ctx.fillStyle = '#E6B84C';
    ctx.fill();

    // Bold dark marker 'F' key letter in center
    ctx.fillStyle = '#1E150E';
    ctx.font = '900 54px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('F', 64, 63);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private createCoverMarker(): THREE.Group {
    const group = new THREE.Group();

    const tapeFillMat = new THREE.MeshBasicMaterial({
      color: 0xe6b84c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x2a1d12,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.coverMarkerMats.push(tapeFillMat, inkMat);

    // Grounded masking-tape U-bracket showing exact snap spot on the floor
    const backInk = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.15), inkMat);
    backInk.rotation.x = -Math.PI / 2;
    backInk.position.set(0, 0.032, -0.26);
    group.add(backInk);

    const backBar = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1), tapeFillMat);
    backBar.rotation.x = -Math.PI / 2;
    backBar.position.set(0, 0.038, -0.26);
    group.add(backBar);

    for (const side of [-1, 1]) {
      const sideInk = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.48), inkMat);
      sideInk.rotation.x = -Math.PI / 2;
      sideInk.position.set(side * 0.35, 0.032, -0.06);
      group.add(sideInk);

      const sideBar = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.42), tapeFillMat);
      sideBar.rotation.x = -Math.PI / 2;
      sideBar.position.set(side * 0.35, 0.038, -0.06);
      group.add(sideBar);
    }

    // Always-readable DIY paper 'F' shield sprite floating cleanly over the targeted cover edge
    this.coverMarkerBadgeTex = this.createCoverBadgeTexture();
    const spriteMat = new THREE.SpriteMaterial({
      map: this.coverMarkerBadgeTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.coverMarkerMats.push(spriteMat);

    this.coverMarkerBadge = new THREE.Sprite(spriteMat);
    this.coverMarkerBadge.renderOrder = 25;
    this.coverMarkerBadge.scale.set(0.56, 0.56, 1);
    this.coverMarkerBadge.position.set(0, 1.35, -0.28);
    group.add(this.coverMarkerBadge);

    return group;
  }

  private resetCoverState(): void {
    this.activeCover = null;
    this.hoveredCover = null;
    this.coverTransitioning = false;
    this.coverTransitionTimer = 0;
    this.coverDashFovKick = 0;
    this.coverPeekAmount = 0;
    this.coverStanceAmount = 0;
    this.coverPeekRoll = 0;
    this.coverFireHoldTimer = 0;
    this.pendingCoverShotTimer = 0;
    this.coverBackExitTimer = 0;
    this.coverPromptText = '';
    if (this.coverMarkerGroup) {
      this.coverMarkerGroup.visible = false;
    }
  }

  private exitCover(): void {
    if (!this.activeCover) return;
    this.activeCover = null;
    this.coverTransitioning = false;
    this.coverTransitionTimer = 0;
    this.coverFireHoldTimer = 0;
    this.pendingCoverShotTimer = 0;
    this.coverBackExitTimer = 0;
    this.hudDirty = true;
  }

  private isValidCoverCollider(c: ColliderBox): boolean {
    if (c.enabled === false) return false;
    if (c.minY > 0.35 || c.maxY < 1.12) return false;
    const sx = c.maxX - c.minX;
    const sz = c.maxZ - c.minZ;
    if (c.isWall) {
      // Allow interior partition baffles / pillars, exclude huge room perimeter walls
      const maxDim = Math.max(sx, sz);
      const minDim = Math.min(sx, sz);
      return maxDim >= 0.7 && maxDim <= 6.8 && minDim >= 0.28 && minDim <= 2.2;
    }
    return sx >= 0.52 && sx <= 7.2 && sz >= 0.52 && sz <= 7.2;
  }

  private rayIntersectBox(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    c: ColliderBox,
    maxDist: number
  ): { t: number; hitX: number; hitY: number; hitZ: number; nx: number; nz: number } | null {
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    const tx1 = (c.minX - ox) * invX;
    const tx2 = (c.maxX - ox) * invX;
    const tminX = Math.min(tx1, tx2);
    const tmaxX = Math.max(tx1, tx2);

    const ty1 = (c.minY - oy) * invY;
    const ty2 = (c.maxY - oy) * invY;
    const tminY = Math.min(ty1, ty2);
    const tmaxY = Math.max(ty1, ty2);

    const tz1 = (c.minZ - oz) * invZ;
    const tz2 = (c.maxZ - oz) * invZ;
    const tminZ = Math.min(tz1, tz2);
    const tmaxZ = Math.max(tz1, tz2);

    const tEnter = Math.max(tminX, tminY, tminZ);
    const tExit = Math.min(tmaxX, tmaxY, tmaxZ);
    if (tExit < 0 || tEnter > tExit || tEnter > maxDist) return null;

    const t = tEnter >= 0 ? tEnter : tExit;
    if (t < 0.12 || t > maxDist) return null;

    const hitX = ox + dx * t;
    const hitY = oy + dy * t;
    const hitZ = oz + dz * t;

    let nx = 0;
    let nz = 0;
    if (tEnter === tminX) {
      nx = dx > 0 ? -1 : 1;
    } else if (tEnter === tminZ) {
      nz = dz > 0 ? -1 : 1;
    } else {
      // Hit top or bottom face: pick horizontal face oriented toward player
      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const relX = (this.playerPos.x - cx) / Math.max(0.2, (c.maxX - c.minX) * 0.5);
      const relZ = (this.playerPos.z - cz) / Math.max(0.2, (c.maxZ - c.minZ) * 0.5);
      if (Math.abs(relX) >= Math.abs(relZ)) {
        nx = relX >= 0 ? 1 : -1;
      } else {
        nz = relZ >= 0 ? 1 : -1;
      }
    }

    return { t, hitX, hitY, hitZ, nx, nz };
  }

  private pointHitsOtherCollider(
    x: number,
    y: number,
    z: number,
    ignoreA: ColliderBox | null,
    ignoreB: ColliderBox | null
  ): boolean {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false || c === ignoreA || c === ignoreB) continue;
      if (x >= c.minX && x <= c.maxX && y >= c.minY && y <= c.maxY && z >= c.minZ && z <= c.maxZ) {
        return true;
      }
    }
    return false;
  }

  private isHighCoverCornerOpen(
    c: ColliderBox,
    faceMidX: number,
    faceMidZ: number,
    nx: number,
    nz: number,
    tx: number,
    tz: number,
    halfWidth: number,
    sideSign: -1 | 1
  ): boolean {
    const cornerT = sideSign * Math.max(0, halfWidth - 0.12);
    const standX = faceMidX + nx * COVER_STAND_OFFSET + tx * cornerT;
    const standZ = faceMidZ + nz * COVER_STAND_OFFSET + tz * cornerT;
    if (this.playerCollidesAt(standX, 0, standZ, PLAYER_CROUCH_HEIGHT)) {
      return false;
    }
    // Check clear peek space 0.52m past the physical corner edge at chest/eye height
    const peekX = faceMidX + nx * (COVER_STAND_OFFSET - 0.18) + tx * (sideSign * (halfWidth + 0.44));
    const peekZ = faceMidZ + nz * (COVER_STAND_OFFSET - 0.18) + tz * (sideSign * (halfWidth + 0.44));
    return (
      !this.pointHitsCollider(peekX, 1.48, peekZ) &&
      !this.pointHitsCollider(peekX, 1.15, peekZ)
    );
  }

  private buildCoverAnchorOnFace(
    c: ColliderBox,
    nx: number,
    nz: number,
    targetX: number,
    targetZ: number
  ): CoverAnchor | null {
    const isLowCover = c.maxY <= COVER_LOW_MAX_Y;
    const tx = -nz;
    const tz = nx;

    let faceMidX: number;
    let faceMidZ: number;
    let halfWidth: number;
    if (Math.abs(nx) > 0.5) {
      faceMidX = nx > 0 ? c.maxX : c.minX;
      faceMidZ = (c.minZ + c.maxZ) * 0.5;
      halfWidth = (c.maxZ - c.minZ) * 0.5;
    } else {
      faceMidX = (c.minX + c.maxX) * 0.5;
      faceMidZ = nz > 0 ? c.maxZ : c.minZ;
      halfWidth = (c.maxX - c.minX) * 0.5;
    }

    const edgeInset = isLowCover
      ? Math.min(0.24, halfWidth * 0.32)
      : Math.min(0.1, halfWidth * 0.18);
    const maxSpan = Math.max(0, halfWidth - edgeInset);
    const minT = -maxSpan;
    const maxT = maxSpan;

    const rawT = (targetX - faceMidX) * tx + (targetZ - faceMidZ) * tz;
    let currentT = THREE.MathUtils.clamp(rawT, minT, maxT);

    let openLeftCorner = true;
    let openRightCorner = true;
    let peekSide: -1 | 1 = currentT >= 0 ? 1 : -1;

    if (!isLowCover) {
      openLeftCorner = this.isHighCoverCornerOpen(c, faceMidX, faceMidZ, nx, nz, tx, tz, halfWidth, -1);
      openRightCorner = this.isHighCoverCornerOpen(c, faceMidX, faceMidZ, nx, nz, tx, tz, halfWidth, 1);

      // On high cover, automatically snap to an unobstructed firing corner so peeking ALWAYS clears the edge
      if (openLeftCorner && openRightCorner) {
        peekSide = rawT >= 0 ? 1 : -1;
        if (halfWidth > 0.58) {
          currentT = peekSide > 0 ? maxT : minT;
        }
      } else if (openRightCorner) {
        peekSide = 1;
        currentT = maxT;
      } else if (openLeftCorner) {
        peekSide = -1;
        currentT = minT;
      } else {
        // Neither corner has space to peek around this face
        return null;
      }
    }

    const anchorX = faceMidX + nx * COVER_STAND_OFFSET + tx * currentT;
    const anchorZ = faceMidZ + nz * COVER_STAND_OFFSET + tz * currentT;

    // Must be on the flat floor and free of blocking colliders
    if (this.playerCollidesAt(anchorX, 0, anchorZ, PLAYER_CROUCH_HEIGHT)) {
      return null;
    }

    // Prevent snapping across locked gates or solid intervening walls (ignore target & current cover corners)
    const distToAnchor = Math.hypot(anchorX - this.playerPos.x, anchorZ - this.playerPos.z);
    if (distToAnchor > COVER_TARGET_RANGE + 1.4) return null;
    const activeCol = this.activeCover?.collider ?? null;
    if (distToAnchor > 0.75) {
      const steps = Math.max(2, Math.ceil(distToAnchor / 0.85));
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        const sx = THREE.MathUtils.lerp(this.playerPos.x, anchorX, f);
        const sz = THREE.MathUtils.lerp(this.playerPos.z, anchorZ, f);
        if (this.pointHitsOtherCollider(sx, 0.85, sz, c, activeCol)) {
          return null;
        }
      }
    }

    return {
      collider: c,
      anchorPos: new THREE.Vector3(anchorX, 0, anchorZ),
      normalX: nx,
      normalZ: nz,
      tangentX: tx,
      tangentZ: tz,
      faceMidX,
      faceMidZ,
      halfWidth,
      minT,
      maxT,
      currentT,
      isLowCover,
      openLeftCorner,
      openRightCorner,
      peekSide,
      coverTopY: c.maxY,
    };
  }

  private castCoverRay(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    ignoreCollider: ColliderBox | null
  ): CoverAnchor | null {
    let closestBlockingT = COVER_TARGET_RANGE;
    let bestCoverHit: {
      c: ColliderBox;
      t: number;
      hitX: number;
      hitZ: number;
      nx: number;
      nz: number;
    } | null = null;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false || c === ignoreCollider) continue;
      const hit = this.rayIntersectBox(ox, oy, oz, dx, dy, dz, c, closestBlockingT);
      if (!hit) continue;

      if (this.isValidCoverCollider(c)) {
        closestBlockingT = hit.t;
        bestCoverHit = {
          c,
          t: hit.t,
          hitX: hit.hitX,
          hitZ: hit.hitZ,
          nx: hit.nx,
          nz: hit.nz,
        };
      } else {
        // Non-cover solid wall/gate occludes anything behind it
        closestBlockingT = hit.t;
        bestCoverHit = null;
      }
    }

    if (!bestCoverHit) return null;

    // Pick the face oriented toward the player's current side of the cover
    const toPlayerX = this.playerPos.x - bestCoverHit.hitX;
    const toPlayerZ = this.playerPos.z - bestCoverHit.hitZ;
    let nx = bestCoverHit.nx;
    let nz = bestCoverHit.nz;
    if (toPlayerX * nx + toPlayerZ * nz < -0.15) {
      nx = -nx;
      nz = -nz;
    }

    const candidate = this.buildCoverAnchorOnFace(
      bestCoverHit.c,
      nx,
      nz,
      bestCoverHit.hitX,
      bestCoverHit.hitZ
    );
    if (!candidate) return null;

    if (
      this.activeCover &&
      this.activeCover.collider === candidate.collider &&
      this.activeCover.normalX === candidate.normalX &&
      this.activeCover.normalZ === candidate.normalZ &&
      candidate.anchorPos.distanceTo(this.playerPos) < 1.35
    ) {
      return null;
    }

    return candidate;
  }

  private findAimedCoverTarget(): CoverAnchor | null {
    if (!this.grounded && !this.activeCover) return null;

    this.camera.getWorldDirection(_rayDir);
    const ox = this.camera.position.x;
    // When tucked behind low cover, scan from just above the rim so you can seamlessly target cover across the room
    const oy =
      this.activeCover && this.activeCover.isLowCover
        ? Math.max(this.camera.position.y, this.activeCover.coverTopY + 0.14)
        : this.camera.position.y;
    const oz = this.camera.position.z;
    const ignoreOwn = this.activeCover?.collider ?? null;

    // 1. Direct center crosshair ray
    const direct = this.castCoverRay(ox, oy, oz, _rayDir.x, _rayDir.y, _rayDir.z, ignoreOwn);
    if (direct) return direct;

    // 2. Generous magnetic reticle cone (±4.5°) so aiming near crate edges or rims snaps effortlessly
    _vecB.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    _vecC.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const coneOffsets: Array<[number, number]> = [
      [0, -0.08],
      [-0.075, -0.03],
      [0.075, -0.03],
      [0, 0.06],
    ];
    for (let k = 0; k < coneOffsets.length; k++) {
      const [oxOff, oyOff] = coneOffsets[k];
      _vecA
        .copy(_rayDir)
        .addScaledVector(_vecB, oxOff)
        .addScaledVector(_vecC, oyOff)
        .normalize();
      const coneHit = this.castCoverRay(ox, oy, oz, _vecA.x, _vecA.y, _vecA.z, ignoreOwn);
      if (coneHit) return coneHit;
    }

    return null;
  }

  private findNearbyCoverFallback(): CoverAnchor | null {
    let best: CoverAnchor | null = null;
    let bestScore = Infinity;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!this.isValidCoverCollider(c)) continue;

      const clampedX = THREE.MathUtils.clamp(this.playerPos.x, c.minX, c.maxX);
      const clampedZ = THREE.MathUtils.clamp(this.playerPos.z, c.minZ, c.maxZ);
      const dist = Math.hypot(this.playerPos.x - clampedX, this.playerPos.z - clampedZ);
      if (dist > COVER_PROXIMITY_RANGE) continue;

      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const relX = (this.playerPos.x - cx) / Math.max(0.2, (c.maxX - c.minX) * 0.5);
      const relZ = (this.playerPos.z - cz) / Math.max(0.2, (c.maxZ - c.minZ) * 0.5);
      let nx = 0;
      let nz = 0;
      if (Math.abs(relX) >= Math.abs(relZ)) {
        nx = relX >= 0 ? 1 : -1;
      } else {
        nz = relZ >= 0 ? 1 : -1;
      }

      const candidate = this.buildCoverAnchorOnFace(c, nx, nz, clampedX, clampedZ);
      if (!candidate) continue;

      // Prefer cover that is in front of the player
      const toCovX = clampedX - this.playerPos.x;
      const toCovZ = clampedZ - this.playerPos.z;
      const invD = 1 / Math.max(0.05, dist);
      const facingDot = (toCovX * _forward.x + toCovZ * _forward.z) * invD;
      const score = dist - facingDot * 0.85;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    return best;
  }

  private isClearOfActiveCover(): boolean {
    if (!this.activeCover) return true;
    this.camera.getWorldDirection(_rayDir);
    const hit = this.rayIntersectBox(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      _rayDir.x,
      _rayDir.y,
      _rayDir.z,
      this.activeCover.collider,
      1.15
    );
    return hit === null;
  }

  private handleCoverKeyPress(): void {
    const target = this.hoveredCover ?? (!this.activeCover ? this.findNearbyCoverFallback() : null);

    if (target) {
      this.activeCover = {
        ...target,
        anchorPos: target.anchorPos.clone(),
      };
      this.coverTransitioning = true;
      this.coverTransitionTimer = 0;
      this.crouchToggled = false;
      this.coverBackExitTimer = 0;
      this.sound.playPaperBounce();
      this.hudDirty = true;
      return;
    }

    if (this.activeCover) {
      this.exitCover();
    }
  }

  private updateCoverTargetAndMarker(dt: number): void {
    if (this.phase !== 'playing') {
      this.hoveredCover = null;
      this.coverMarkerGroup.visible = false;
      this.coverPromptText = '';
      return;
    }

    const aimed = this.findAimedCoverTarget();
    this.hoveredCover = aimed;

    let nextPrompt = '';
    if (aimed) {
      nextPrompt = this.activeCover ? 'Deckung wechseln' : 'In Deckung';
    } else if (!this.activeCover) {
      const nearby = this.findNearbyCoverFallback();
      if (nearby && nearby.anchorPos.distanceTo(this.playerPos) < 1.55) {
        nextPrompt = 'In Deckung';
      }
    }

    if (nextPrompt !== this.coverPromptText) {
      this.coverPromptText = nextPrompt;
      this.hudDirty = true;
    }

    if (aimed) {
      this.coverMarkerGroup.visible = true;
      this.coverMarkerGroup.position.set(aimed.anchorPos.x, 0, aimed.anchorPos.z);
      this.coverMarkerGroup.rotation.y = Math.atan2(aimed.normalX, aimed.normalZ);

      // Float 'F' shield badge cleanly above low-cover rim or right at chest height on tall corners
      const badgeBaseY = aimed.isLowCover ? aimed.coverTopY + 0.34 : 1.38;
      this.coverMarkerBadge.position.set(
        0,
        badgeBaseY + Math.sin(this.elapsedTime * 5.2) * 0.055,
        -0.36
      );
      const dist = this.camera.position.distanceTo(aimed.anchorPos);
      const badgeScale = THREE.MathUtils.clamp(0.42 + dist * 0.032, 0.46, 0.78);
      this.coverMarkerBadge.scale.set(badgeScale, badgeScale, 1);
    } else {
      this.coverMarkerGroup.visible = false;
    }
    void dt;
  }

  private computeSafeOffsetDistance(
    dirX: number,
    dirZ: number,
    maxDist: number,
    eyeY: number
  ): number {
    const margin = 0.2;
    const steps = 12;
    let safeDist = 0;

    for (let s = 1; s <= steps; s++) {
      const d = (maxDist * s) / steps;
      const px = this.playerPos.x + dirX * d;
      const pz = this.playerPos.z + dirZ * d;
      const probeX = px + dirX * margin;
      const probeZ = pz + dirZ * margin;
      if (
        this.pointHitsCollider(probeX, eyeY, probeZ) ||
        this.pointHitsCollider(probeX, eyeY - 0.14, probeZ) ||
        this.pointHitsCollider(px, eyeY, pz)
      ) {
        break;
      }
      safeDist = d;
    }
    return safeDist;
  }

  private updatePlayer(dt: number): void {
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // Auto-exit cover if a destructible cardboard cover crate broke beneath us
    if (this.activeCover && this.activeCover.collider.enabled === false) {
      this.exitCover();
      this.showNotice('Deckung zerstört!');
    }

    if (this.coverFireHoldTimer > 0) {
      this.coverFireHoldTimer = Math.max(0, this.coverFireHoldTimer - dt);
    }
    if (this.pendingCoverShotTimer > 0) {
      this.pendingCoverShotTimer = Math.max(0, this.pendingCoverShotTimer - dt);
    }

    // Toggle crouch stance on C (KeyC) with ceiling headroom check
    const wantsCrouch = this.crouchToggled && !this.activeCover;
    const prevCrouch = this.isCrouching;
    if (wantsCrouch) {
      this.isCrouching = true;
    } else if (this.isCrouching) {
      if (!this.playerCollidesAt(this.playerPos.x, this.playerPos.y, this.playerPos.z, PLAYER_HEIGHT)) {
        this.isCrouching = false;
      }
    }
    if (this.isCrouching !== prevCrouch) {
      this.hudDirty = true;
    }
    this.crouchAmount = THREE.MathUtils.damp(this.crouchAmount, this.isCrouching ? 1 : 0, 12, dt);

    // Smoothly blend into/out of cover stance height & kinetic dash FOV kick
    this.coverStanceAmount = THREE.MathUtils.damp(
      this.coverStanceAmount,
      this.activeCover ? 1 : 0,
      this.activeCover ? 16 : 12,
      dt
    );
    this.coverDashFovKick = THREE.MathUtils.damp(
      this.coverDashFovKick,
      this.coverTransitioning ? 1 : 0,
      14,
      dt
    );

    // Auto-peek out of cover on Left Mouse Button (shooting) OR Right Mouse Button (ADS)
    const wantsCoverPeek = Boolean(
      this.activeCover &&
        !this.coverTransitioning &&
        !this.isReloading &&
        (this.aimDownSights ||
          this.mouseDown ||
          this.coverFireHoldTimer > 0 ||
          this.pendingCoverShotTimer > 0)
    );
    const prevPeekActive = this.coverPeekAmount > 0.35;
    this.coverPeekAmount = THREE.MathUtils.damp(
      this.coverPeekAmount,
      wantsCoverPeek ? 1 : 0,
      wantsCoverPeek ? 26 : 14,
      dt
    );
    if (this.coverPeekAmount < 0.002 && !wantsCoverPeek) {
      this.coverPeekAmount = 0;
    }
    if ((this.coverPeekAmount > 0.35) !== prevPeekActive) {
      this.hudDirty = true;
    }

    // Right-click Aim Down Sights (drops smoothly during reload or mid cover-dash)
    const targetAds = this.aimDownSights && !this.isReloading && !this.coverTransitioning ? 1 : 0;
    const prevAds = this.adsAmount;
    this.adsAmount = THREE.MathUtils.damp(this.adsAmount, targetAds, 16, dt);
    if (Math.abs(this.adsAmount - prevAds) > 0.008) {
      this.hudDirty = true;
    }

    const baseDynamicFov = BASE_FOV + this.coverDashFovKick * 4.2;
    const targetFov = THREE.MathUtils.lerp(baseDynamicFov, this.getTargetAdsFov(), this.adsAmount);
    this.setCameraFov(targetFov);

    let inputZ = 0;
    let inputX = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) inputZ += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) inputZ -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) inputX += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) inputX -= 1;

    const isMoving = inputX !== 0 || inputZ !== 0;
    const shiftHeld = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']);

    // Q / E Tactical Cover Leaning (hold Q = left, hold E = right)
    const leanInput = (this.keys['KeyE'] ? 1 : 0) - (this.keys['KeyQ'] ? 1 : 0);
    const absLeanNow = Math.abs(this.leanAmount);

    let sprinting = false;

    if (this.activeCover && this.coverTransitioning) {
      // Fast kinetic cover-dash slide with obstacle corner-steering
      this.coverTransitionTimer += dt;
      const toX = this.activeCover.anchorPos.x - this.playerPos.x;
      const toZ = this.activeCover.anchorPos.z - this.playerPos.z;
      const dist = Math.hypot(toX, toZ);

      if (dist <= 0.1) {
        this.playerPos.x = this.activeCover.anchorPos.x;
        this.playerPos.z = this.activeCover.anchorPos.z;
        this.playerVel.x = 0;
        this.playerVel.z = 0;
        this.coverTransitioning = false;
        this.hudDirty = true;
      } else {
        const dashSpeed = Math.min(14.5, Math.max(6.8, dist * 8.5));
        const dirX = toX / dist;
        const dirZ = toZ / dist;
        const vx = dirX * dashSpeed;
        const vz = dirZ * dashSpeed;
        this.playerVel.x = vx;
        this.playerVel.z = vz;

        let movedX = false;
        let movedZ = false;
        const nextX = this.playerPos.x + vx * dt;
        if (!this.playerCollidesAt(nextX, this.playerPos.y, this.playerPos.z, PLAYER_CROUCH_HEIGHT)) {
          this.playerPos.x = nextX;
          movedX = true;
        }
        const nextZ = this.playerPos.z + vz * dt;
        if (!this.playerCollidesAt(this.playerPos.x, this.playerPos.y, nextZ, PLAYER_CROUCH_HEIGHT)) {
          this.playerPos.z = nextZ;
          movedZ = true;
        }

        // Smoothly steer around a crate corner if one axis is grazing an edge
        if (!movedX || !movedZ) {
          const perpX = -dirZ;
          const perpZ = dirX;
          const steerStep = dashSpeed * 0.65 * dt;
          for (const sign of [1, -1]) {
            const sx = this.playerPos.x + perpX * sign * steerStep;
            const sz = this.playerPos.z + perpZ * sign * steerStep;
            if (!this.playerCollidesAt(sx, this.playerPos.y, sz, PLAYER_CROUCH_HEIGHT)) {
              this.playerPos.x = sx;
              this.playerPos.z = sz;
              movedX = true;
              break;
            }
          }
        }

        if ((!movedX && !movedZ && this.coverTransitionTimer > 0.25) || this.coverTransitionTimer > 1.35) {
          this.exitCover();
        }
      }
      this.playerVel.y -= GRAVITY * dt;
    } else if (this.activeCover) {
      // Settled in cover: lateral shimmy along face + deliberate pull-away / sprint exit
      const cov = this.activeCover;
      let wishDirX = 0;
      let wishDirZ = 0;
      if (isMoving) {
        const invLen = 1 / Math.hypot(inputX, inputZ);
        wishDirX = (_forward.x * inputZ + _right.x * inputX) * invLen;
        wishDirZ = (_forward.z * inputZ + _right.z * inputX) * invLen;
      }

      const awayDot = wishDirX * cov.normalX + wishDirZ * cov.normalZ;
      if (isMoving && shiftHeld && awayDot > 0.2) {
        // Instant sprint break-out from cover
        this.exitCover();
      } else if (isMoving && awayDot > 0.48) {
        this.coverBackExitTimer += dt;
        if (this.coverBackExitTimer >= 0.12) {
          this.exitCover();
          // Give immediate smooth exit momentum so walking out feels zero-friction
          this.playerVel.x = wishDirX * WALK_SPEED * 0.72;
          this.playerVel.z = wishDirZ * WALK_SPEED * 0.72;
        }
      } else {
        this.coverBackExitTimer = 0;
      }

      if (this.activeCover) {
        const alongDot = wishDirX * cov.tangentX + wishDirZ * cov.tangentZ;
        const shimmySpeed = THREE.MathUtils.lerp(4.4, 2.3, Math.max(this.coverPeekAmount, this.adsAmount));

        // On high cover, if player triggers peek while standing far from their open corner, auto-glide to the corner!
        let autoSlideSign = 0;
        if (!cov.isLowCover && wantsCoverPeek && Math.abs(alongDot) <= 0.15) {
          const targetCornerT = cov.peekSide > 0 ? cov.maxT : cov.minT;
          const deltaCorner = targetCornerT - cov.currentT;
          if (Math.abs(deltaCorner) > 0.06) {
            autoSlideSign = Math.sign(deltaCorner);
          }
        }

        const effectiveMove = Math.abs(alongDot) > 0.15 ? alongDot * shimmySpeed : autoSlideSign * 6.8;
        if (Math.abs(effectiveMove) > 0.05 && cov.maxT > cov.minT + 0.03) {
          const desiredT = THREE.MathUtils.clamp(
            cov.currentT + effectiveMove * dt,
            cov.minT,
            cov.maxT
          );
          const candX = cov.faceMidX + cov.normalX * COVER_STAND_OFFSET + cov.tangentX * desiredT;
          const candZ = cov.faceMidZ + cov.normalZ * COVER_STAND_OFFSET + cov.tangentZ * desiredT;
          if (!this.playerCollidesAt(candX, this.playerPos.y, candZ, PLAYER_CROUCH_HEIGHT)) {
            const deltaX = candX - this.playerPos.x;
            const deltaZ = candZ - this.playerPos.z;
            cov.currentT = desiredT;
            cov.anchorPos.set(candX, 0, candZ);
            this.playerPos.x = candX;
            this.playerPos.z = candZ;
            this.playerVel.x = deltaX / Math.max(0.001, dt);
            this.playerVel.z = deltaZ / Math.max(0.001, dt);
            // Update preferred open peek corner when sliding manually
            if (Math.abs(alongDot) > 0.15 && Math.abs(cov.currentT) > 0.08) {
              const preferred: -1 | 1 = cov.currentT >= 0 ? 1 : -1;
              if ((preferred > 0 && cov.openRightCorner) || (preferred < 0 && cov.openLeftCorner)) {
                cov.peekSide = preferred;
              }
            }
          } else {
            this.playerVel.x = 0;
            this.playerVel.z = 0;
          }
        } else {
          // Keep crisply anchored to cover spot
          this.playerPos.x = THREE.MathUtils.damp(this.playerPos.x, cov.anchorPos.x, 18, dt);
          this.playerPos.z = THREE.MathUtils.damp(this.playerPos.z, cov.anchorPos.z, 18, dt);
          this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, 0, 18, dt);
          this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, 0, 18, dt);
        }
      }
      this.playerVel.y -= GRAVITY * dt;
    } else {
      // Standard free FPS movement
      sprinting =
        shiftHeld &&
        !this.isCrouching &&
        this.adsAmount < 0.25 &&
        leanInput === 0 &&
        absLeanNow < 0.2;
      let targetSpeed = this.isCrouching
        ? CROUCH_SPEED
        : sprinting && inputZ > 0
        ? SPRINT_SPEED
        : WALK_SPEED;
      if (this.adsAmount > 0.05) {
        targetSpeed *= THREE.MathUtils.lerp(1, 0.72, this.adsAmount);
      }
      if (absLeanNow > 0.05) {
        targetSpeed *= THREE.MathUtils.lerp(1, 0.68, absLeanNow);
      }

      let wishX = 0;
      let wishZ = 0;
      if (isMoving) {
        const invLen = 1 / Math.hypot(inputX, inputZ);
        wishX = (_forward.x * inputZ + _right.x * inputX) * invLen * targetSpeed;
        wishZ = (_forward.z * inputZ + _right.z * inputX) * invLen * targetSpeed;
      }

      const accel = this.grounded ? 14 : 4.5;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, wishX, accel, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, wishZ, accel, dt);
      this.playerVel.y -= GRAVITY * dt;

      const nextX = this.playerPos.x + this.playerVel.x * dt;
      if (!this.playerCollidesAt(nextX, this.playerPos.y, this.playerPos.z)) {
        this.playerPos.x = nextX;
      } else {
        this.playerVel.x = 0;
      }

      const nextZ = this.playerPos.z + this.playerVel.z * dt;
      if (!this.playerCollidesAt(this.playerPos.x, this.playerPos.y, nextZ)) {
        this.playerPos.z = nextZ;
      } else {
        this.playerVel.z = 0;
      }
    }

    const wasGrounded = this.grounded;
    const impactSpeed = -this.playerVel.y;
    const supportY = this.getSupportHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    this.playerPos.y += this.playerVel.y * dt;

    if (this.playerPos.y <= supportY) {
      this.playerPos.y = supportY;
      this.playerVel.y = 0;
      this.grounded = true;
      if (!wasGrounded && impactSpeed > 3.8) {
        if (this.isCrouching || this.activeCover) {
          this.notifyEnemiesOfNoise(this.playerPos, 3.2, 0.5, 1.8);
        } else {
          this.notifyEnemiesOfNoise(this.playerPos, 7.6, 0.58, 3.8);
        }
      }
    } else {
      this.grounded = false;
    }

    // Keep sun shadow frustum centered around the player in 2D (handles left/right branching!)
    this.sunKey.position.set(this.playerPos.x + 12, 22, this.playerPos.z + 10);
    this.sunKey.target.position.set(this.playerPos.x, 0, this.playerPos.z - 4);
    this.sunKey.target.updateMatrixWorld();

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.8 && !this.coverTransitioning) {
      const bobRate = this.isCrouching || this.activeCover ? 6.8 : sprinting ? 12.5 : 9.2;
      this.bobTimer += dt * bobRate;
    } else {
      this.bobTimer = THREE.MathUtils.damp(this.bobTimer, 0, 6, dt);
    }

    // Footstep sound propagation: sprinting is loud (9.5 m), walking is subtle (4.8 m), crouching/cover shimmy is silent
    if (this.grounded && horizSpeed > 1.2 && !this.isCrouching && !this.activeCover) {
      const fastStep = horizSpeed > WALK_SPEED * 1.12;
      const stepInterval = fastStep ? 0.3 : 0.46;
      this.footstepNoiseTimer += dt;
      if (this.footstepNoiseTimer >= stepInterval) {
        this.footstepNoiseTimer = 0;
        if (fastStep) {
          this.notifyEnemiesOfNoise(this.playerPos, 9.5, 0.6, 4.4);
        } else {
          this.notifyEnemiesOfNoise(this.playerPos, 4.8, 0.55, 2.6);
        }
      }
    } else {
      this.footstepNoiseTimer = 0;
    }
    const bobScale =
      (1 - this.adsAmount * 0.72) *
      (1 - this.crouchAmount * 0.35) *
      (this.activeCover ? 0.25 : 1);
    const bobY =
      this.grounded && horizSpeed > 0.8 && !this.coverTransitioning
        ? Math.sin(this.bobTimer) * 0.055 * bobScale
        : 0;
    const bobX =
      this.grounded && horizSpeed > 0.8 && !this.coverTransitioning
        ? Math.cos(this.bobTimer * 0.5) * 0.032 * bobScale
        : 0;

    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 12, dt);
    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;

    // Resolve single-stage collision-safe camera head offset (zero double-damping lag!)
    const currentEyeHeight = this.getCurrentEyeHeight();
    const eyeWorldY = this.playerPos.y + currentEyeHeight;
    const peekEase = 1 - (1 - this.coverPeekAmount) * (1 - this.coverPeekAmount);

    if (this.activeCover) {
      const cov = this.activeCover;
      let targetPeekRoll = 0;
      let offsetX = 0;
      let offsetY = 0;
      let offsetZ = 0;

      // Allow Q/E to choose peek side cleanly when that corner is open
      if (leanInput !== 0) {
        const screenRightOnTan = _right.x * cov.tangentX + _right.z * cov.tangentZ;
        const desiredSide: -1 | 1 = leanInput * (screenRightOnTan >= 0 ? 1 : -1) >= 0 ? 1 : -1;
        if (
          cov.isLowCover ||
          (desiredSide > 0 && cov.openRightCorner) ||
          (desiredSide < 0 && cov.openLeftCorner)
        ) {
          cov.peekSide = desiredSide;
        }
      }

      if (cov.isLowCover) {
        // Low cover: pop upward (via getCurrentEyeHeight) + lean cleanly forward over the cover rim
        if (peekEase > 0.005) {
          const fwdX = -cov.normalX;
          const fwdZ = -cov.normalZ;
          const safeFwd = this.computeSafeOffsetDistance(fwdX, fwdZ, 0.3, eyeWorldY);
          const fwdDist = safeFwd * peekEase;
          offsetX += fwdX * fwdDist;
          offsetZ += fwdZ * fwdDist;
        }
        // Optional subtle Q/E lateral lean on top of low cover
        let safeLeanTarget = 0;
        if (leanInput !== 0) {
          const safeDist = this.computeSafeOffsetDistance(
            _right.x * leanInput,
            _right.z * leanInput,
            LEAN_MAX_OFFSET * 0.72,
            eyeWorldY
          );
          safeLeanTarget = (safeDist / LEAN_MAX_OFFSET) * leanInput;
        }
        this.leanAmount = THREE.MathUtils.damp(this.leanAmount, safeLeanTarget, 14, dt);
        if (Math.abs(this.leanAmount) < 0.002 && leanInput === 0) this.leanAmount = 0;
        offsetX += _right.x * this.leanAmount * LEAN_MAX_OFFSET;
        offsetZ += _right.z * this.leanAmount * LEAN_MAX_OFFSET;
        offsetY -= Math.abs(this.leanAmount) * LEAN_DROP_Y * 0.55;
        targetPeekRoll = -this.leanAmount * LEAN_MAX_ROLL;

        // Direct single-stage assignment eliminates peek lag so shots clear the rim immediately
        this.leanOffsetWorld.set(offsetX, offsetY, offsetZ);
      } else {
        // High / Corner cover: lean cleanly past the unobstructed firing corner edge
        let sideSign: -1 | 1 = cov.peekSide;
        if (sideSign > 0 && !cov.openRightCorner && cov.openLeftCorner) sideSign = -1;
        if (sideSign < 0 && !cov.openLeftCorner && cov.openRightCorner) sideSign = 1;

        const dirX = cov.tangentX * sideSign;
        const dirZ = cov.tangentZ * sideSign;
        const distToEdge =
          sideSign > 0
            ? Math.max(0, cov.halfWidth - cov.currentT)
            : Math.max(0, cov.halfWidth + cov.currentT);
        // Guaranteed generous clearance past corner so sights & barrel never graze the box
        const desiredSideReach = THREE.MathUtils.clamp(distToEdge + 0.54, 0.68, 1.05);

        const manualPeek = leanInput !== 0 ? 1 : 0;
        const activePeekFactor = Math.max(peekEase, manualPeek);
        if (activePeekFactor > 0.005) {
          const safeSide = this.computeSafeOffsetDistance(dirX, dirZ, desiredSideReach, eyeWorldY);
          const sideDist = safeSide * activePeekFactor;
          offsetX += dirX * sideDist;
          offsetZ += dirZ * sideDist;

          // Once past corner edge, nudge slightly forward so barrel clears cleanly
          if (sideDist >= distToEdge * 0.65) {
            const fwdX = -cov.normalX;
            const fwdZ = -cov.normalZ;
            const probeX = this.playerPos.x + offsetX + fwdX * 0.28;
            const probeZ = this.playerPos.z + offsetZ + fwdZ * 0.28;
            if (!this.pointHitsCollider(probeX, eyeWorldY, probeZ)) {
              offsetX += fwdX * 0.18 * activePeekFactor;
              offsetZ += fwdZ * 0.18 * activePeekFactor;
            }
          }

          const screenRightSign = dirX * _right.x + dirZ * _right.z;
          targetPeekRoll = -THREE.MathUtils.clamp(screenRightSign, -1, 1) * 0.13 * activePeekFactor;
        }
        this.leanAmount = THREE.MathUtils.damp(this.leanAmount, 0, 14, dt);
        this.leanOffsetWorld.set(offsetX, offsetY, offsetZ);
      }

      this.coverPeekRoll = THREE.MathUtils.damp(this.coverPeekRoll, targetPeekRoll, 18, dt);
    } else {
      // Standard Q/E manual cover lean outside of F-snapped cover
      let safeLeanTarget = 0;
      if (leanInput !== 0) {
        const safeDist = this.computeSafeLeanDistance(_right.x, _right.z, leanInput, eyeWorldY);
        safeLeanTarget = (safeDist / LEAN_MAX_OFFSET) * leanInput;
      }
      this.leanAmount = THREE.MathUtils.damp(this.leanAmount, safeLeanTarget, 13, dt);
      if (Math.abs(this.leanAmount) < 0.002 && leanInput === 0) {
        this.leanAmount = 0;
      }
      const leanDist = this.leanAmount * LEAN_MAX_OFFSET;
      this.leanOffsetWorld.x = THREE.MathUtils.damp(this.leanOffsetWorld.x, _right.x * leanDist, 18, dt);
      this.leanOffsetWorld.y = THREE.MathUtils.damp(
        this.leanOffsetWorld.y,
        -Math.abs(this.leanAmount) * LEAN_DROP_Y,
        18,
        dt
      );
      this.leanOffsetWorld.z = THREE.MathUtils.damp(this.leanOffsetWorld.z, _right.z * leanDist, 18, dt);
      this.coverPeekRoll = THREE.MathUtils.damp(this.coverPeekRoll, -this.leanAmount * LEAN_MAX_ROLL, 15, dt);
    }

    this.camera.position.set(
      this.playerPos.x + this.leanOffsetWorld.x + shakeX,
      eyeWorldY + this.leanOffsetWorld.y + bobY + shakeY,
      this.playerPos.z + this.leanOffsetWorld.z
    );

    _euler.set(
      this.pitch + this.recoilPitch * 0.45,
      this.yaw,
      this.coverPeekRoll,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);

    // Update 3D cover highlight marker using freshly positioned camera
    this.updateCoverTargetAndMarker(dt);

    this.recoilZ = THREE.MathUtils.damp(this.recoilZ, 0, 14, dt);
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.switchOffset = THREE.MathUtils.damp(this.switchOffset, 0, 12, dt);

    let reloadDrop = 0;
    let reloadRoll = 0;
    if (this.isReloading) {
      const t = 1 - this.reloadTimer / this.reloadDuration;
      const curve = Math.sin(t * Math.PI);
      reloadDrop = -0.14 * curve;
      reloadRoll = 0.52 * curve;
    }

    // Center modular weapon cleanly using exact per-receiver + per-sight ADS alignment
    const activeView = this.weaponModels[this.activeWeapon];
    const adsOffset = activeView.adsOffset;
    const swayScale = THREE.MathUtils.lerp(1, 0.22, this.adsAmount);
    const adsRecoilZ = this.recoilZ * THREE.MathUtils.lerp(1, 0.32, this.adsAmount);
    // Tuck weapon slightly down/inward when hunkered down in cover and not peeking
    const coverTuck = this.activeCover ? (1 - this.coverPeekAmount) * this.coverStanceAmount : 0;

    const pivotX =
      THREE.MathUtils.lerp(0.24, adsOffset.x, this.adsAmount) +
      bobX * 0.7 * swayScale +
      this.leanAmount * 0.028 * (1 - this.adsAmount) -
      coverTuck * 0.035;
    const pivotY =
      THREE.MathUtils.lerp(-0.22, adsOffset.y, this.adsAmount) +
      bobY * 0.55 * swayScale +
      this.switchOffset +
      reloadDrop -
      coverTuck * 0.075;
    const pivotZ =
      THREE.MathUtils.lerp(-0.34, adsOffset.z, this.adsAmount) + adsRecoilZ + coverTuck * 0.05;

    this.weaponPivot.position.set(pivotX, pivotY, pivotZ);
    const hipLeanRoll = -this.leanAmount * 0.08 * (1 - this.adsAmount);
    this.weaponPivot.rotation.set(
      this.recoilPitch * THREE.MathUtils.lerp(1, 0.55, this.adsAmount) - coverTuck * 0.14,
      coverTuck * 0.24,
      reloadRoll + hipLeanRoll + coverTuck * 0.16
    );

    if (this.weaponSpinVelocity > 0.05 && activeView.spinningParts.length > 0) {
      activeView.spinningParts.forEach((p) => {
        p.rotation.z += this.weaponSpinVelocity * dt;
      });
      this.weaponSpinVelocity = THREE.MathUtils.damp(this.weaponSpinVelocity, 0, 5.5, dt);
    }
  }

  private computeSafeLeanDistance(
    rightX: number,
    rightZ: number,
    leanDir: number,
    eyeY: number
  ): number {
    return this.computeSafeOffsetDistance(rightX * leanDir, rightZ * leanDir, LEAN_MAX_OFFSET, eyeY);
  }

  private playerCollidesAt(
    x: number,
    feetY: number,
    z: number,
    heightOverride?: number
  ): boolean {
    const headY = feetY + (heightOverride ?? this.getCurrentPlayerHeight());
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false) continue;
      if (
        x + PLAYER_RADIUS > c.minX &&
        x - PLAYER_RADIUS < c.maxX &&
        z + PLAYER_RADIUS > c.minZ &&
        z - PLAYER_RADIUS < c.maxZ
      ) {
        if (feetY < c.maxY - 0.14 && headY > c.minY + 0.05) {
          return true;
        }
      }
    }
    return false;
  }

  private getSupportHeightAt(x: number, z: number, currentFeetY: number): number {
    let support = 0;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false || c.isWall) continue;
      if (
        x + PLAYER_RADIUS * 0.85 > c.minX &&
        x - PLAYER_RADIUS * 0.85 < c.maxX &&
        z + PLAYER_RADIUS * 0.85 > c.minZ &&
        z - PLAYER_RADIUS * 0.85 < c.maxZ
      ) {
        if (c.maxY <= currentFeetY + 0.25 && c.maxY > support) {
          support = c.maxY;
        }
      }
    }
    return support;
  }

  private collidesXZ(x: number, z: number, radius: number): boolean {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false) continue;
      if (c.minY > 1.2) continue;
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private pointHitsCollider(x: number, y: number, z: number): boolean {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (c.enabled === false) continue;
      if (x >= c.minX && x <= c.maxX && y >= c.minY && y <= c.maxY && z >= c.minZ && z <= c.maxZ) {
        return true;
      }
    }
    return false;
  }

  // ==================== Main Simulation & Render Loop ====================

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.suspended) {
      this.sound.updateCombatMusic(dt, 'paused');
    } else {
      if (this.phase === 'menu' || this.phase === 'gameover' || this.phase === 'victory') {
        this.sound.updateCombatMusic(dt, 'idle');
        // Scenic camera glide along the freshly generated branching rooms
        this.menuCamTime += dt * 0.24;
        const pts = this.menuCameraPath;
        if (pts.length >= 2) {
          const segCount = pts.length - 1;
          const pingPong = 0.5 - 0.5 * Math.cos(this.menuCamTime * 0.7);
          const scaled = pingPong * segCount;
          const idx = Math.min(segCount - 1, Math.floor(scaled));
          const frac = scaled - idx;
          _vecA.lerpVectors(pts[idx], pts[idx + 1], frac);
          const lookIdx = Math.min(pts.length - 1, idx + 1);
          _vecB.copy(pts[lookIdx]);
          _vecB.y = 1.55;
          this.camera.position.set(
            _vecA.x + Math.sin(this.menuCamTime * 1.4) * 1.35,
            3.35 + Math.sin(this.menuCamTime * 1.9) * 0.22,
            _vecA.z + Math.cos(this.menuCamTime * 1.1) * 1.1
          );
          this.camera.lookAt(_vecB);
          this.sunKey.position.set(_vecA.x + 12, 22, _vecA.z + 10);
          this.sunKey.target.position.set(_vecA.x, 0, _vecA.z - 4);
          this.sunKey.target.updateMatrixWorld();
        }
        this.updateEffects(dt);
      } else if (this.phase === 'playing') {
        this.stepPlaying(dt);
      } else if (this.phase === 'paused') {
        this.sound.updateCombatMusic(dt, 'paused');
      }

      if (!this.webglLost) {
        this.renderer.render(this.scene, this.camera);
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepPlaying(dt: number): void {
    this.elapsedTime += dt;
    this.updatePlayer(dt);

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.activeCover) {
      const readyToShoot =
        !this.coverTransitioning &&
        this.coverPeekAmount >= COVER_PEEK_FIRE_THRESHOLD &&
        (this.isClearOfActiveCover() || this.coverPeekAmount >= 0.96);
      if (readyToShoot) {
        if (this.pendingCoverShotTimer > 0 && !this.isReloading) {
          this.pendingCoverShotTimer = 0;
          this.coverFireHoldTimer = Math.max(this.coverFireHoldTimer, 0.4);
          this.tryFireWeapon();
        } else if (this.mouseDown && this.weaponSpecs[this.activeWeapon].automatic) {
          this.coverFireHoldTimer = 0.36;
          this.tryFireWeapon();
        }
      }
    } else if (this.mouseDown && this.weaponSpecs[this.activeWeapon].automatic) {
      this.tryFireWeapon();
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      this.hudDirty = true;
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.weaponModels[this.activeWeapon].muzzleFlash.visible = false;
      }
    }

    const moveSpread = Math.min(0.28, Math.hypot(this.playerVel.x, this.playerVel.z) * 0.025);
    this.crosshairSpread = THREE.MathUtils.damp(this.crosshairSpread, moveSpread, 10, dt);

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) {
        this.hitMarker = 'none';
        this.hudDirty = true;
      }
    }

    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      this.hudDirty = true;
    }

    // Loop level soundtrack continuously while playing
    this.sound.updateCombatMusic(dt, 'combat');

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = '';
        this.hudDirty = true;
      }
    }

    if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) {
        this.noticeText = '';
        this.hudDirty = true;
      }
    }

    if (this.currencyToastTimer > 0) {
      this.currencyToastTimer -= dt;
      if (this.currencyToastTimer <= 0) {
        this.currencyToast = '';
        this.hudDirty = true;
      }
    }

    // Soft-lock protection for 1-weapon starter loadout: if ALL unlocked weapons hit 0/0, craft an emergency mag
    const totallyDry = this.unlockedSlots.every((id) => {
      const spec = this.weaponSpecs[id];
      const st = this.ammo[id];
      return spec.maxReserve !== -1 && st.mag <= 0 && st.reserve <= 0;
    });
    if (totallyDry && !this.isReloading) {
      this.emergencyAmmoTimer += dt;
      if (this.emergencyAmmoTimer >= 1.5) {
        this.emergencyAmmoTimer = 0;
        const primary = this.unlockedSlots[0] ?? 'blaster';
        const spec = this.weaponSpecs[primary];
        this.ammo[primary].reserve = Math.min(spec.maxReserve, spec.magSize);
        this.showNotice(`Notfall-Bastelmunition (+${spec.magSize} Schuss) nachgebastelt!`);
        this.sound.playReload(true);
        if (this.activeWeapon === primary) {
          this.startReload();
        }
        this.hudDirty = true;
      }
    } else {
      this.emergencyAmmoTimer = 0;
    }

    this.updateRoomsAndGates(dt);
    this.updateRoomSquads(dt);
    this.updateEnemies(dt);
    this.updateEnemyProjectiles(dt);
    this.updatePaperBombs(dt);
    this.updateDestructibleCrates(dt);
    this.updatePickups(dt);
    this.updateCoins(dt);
    this.updateEffects(dt);

    // Throttled HUD sync (~10-20Hz) so timer and crosshair stay fluid without React spam
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08 && (this.hudDirty || this.crosshairSpread > 0.02 || this.hudSyncTimer >= 0.25)) {
      this.hudSyncTimer = 0;
      this.hudDirty = false;
      this.emitHud();
    }
  }

  private buildMiniMapSnapshot(): MiniMapSnapshot {
    return {
      rooms: this.rooms.map((r) => ({
        id: r.id,
        gx: r.gx,
        gz: r.gz,
        archetype: r.archetype,
        isSideRoom: r.isSideRoom,
        connections: r.connections,
        visited: this.visitedRooms.has(r.id),
        cleared: this.clearedRooms.has(r.id),
        isCurrent: r.id === this.currentRoomId,
      })),
      gates: this.gates.map((g) => ({
        gx: g.gx,
        gz: g.gz,
        dir: g.dir,
        isOpen: g.isOpen,
      })),
      playerGridX: this.playerPos.x / this.cellSize,
      playerGridZ: this.playerPos.z / this.cellSize,
      playerYaw: this.yaw,
      goalUnlocked: this.goalUnlocked,
    };
  }

  private emitHud(): void {
    const reloadProgress = this.isReloading
      ? THREE.MathUtils.clamp(1 - this.reloadTimer / this.reloadDuration, 0, 1)
      : 0;

    const currentRoom = this.rooms[this.currentRoomId] ?? this.rooms[0];
    const totalMain = Math.max(1, this.mainCombatRoomIds.length);
    const displaySector =
      currentRoom && currentRoom.mainStepIndex >= 1
        ? currentRoom.mainStepIndex
        : Math.min(totalMain, Math.max(1, this.highestMainStep));

    const roomEnemies = currentRoom
      ? this.enemies.filter((e) => e.roomId === currentRoom.id)
      : [];
    const alertedInRoom = roomEnemies.filter((e) => this.isAlertState(e.aiState)).length;

    let objectiveText = '';
    if (this.goalUnlocked) {
      objectiveText = 'Betritt die grüne Ziel-Plattform!';
    } else if (currentRoom && isStartArchetype(currentRoom.archetype)) {
      objectiveText = 'Rücke in Sektor 1 vor — achte auf Abzweigungen!';
    } else if (currentRoom?.isSideRoom) {
      objectiveText =
        roomEnemies.length > 0
          ? `Nebenraum: ${roomEnemies.length} Wachen bewachen Vorräte`
          : 'Vorräte gesichert — zurück zum Hauptweg';
    } else if (roomEnemies.length > 0) {
      objectiveText = `${roomEnemies.length} Gegner im Raum`;
    } else {
      objectiveText = 'Schleuse offen — folge den Bodenpfeilen!';
    }

    const activeBoss = this.enemies.find((e) => e.isBoss);
    let bossHud: BossHudState | null = null;
    if (
      activeBoss &&
      (currentRoom?.id === activeBoss.roomId ||
        this.isAlertState(activeBoss.aiState) ||
        activeBoss.hp < activeBoss.maxHp ||
        activeBoss.armor < activeBoss.maxArmor)
    ) {
      const phaseLabel =
        activeBoss.bossPhase === 1
          ? 'Phase 1 · Paketband-Panzerung'
          : activeBoss.bossPhase === 2
          ? 'Phase 2 · Verstärkungs-Alarm'
          : 'Phase 3 · Zerknitter-Raserei';
      bossHud = {
        active: true,
        name: 'Ober-Paket-Boss',
        hp: Math.max(0, Math.ceil(activeBoss.hp)),
        maxHp: activeBoss.maxHp,
        armor: Math.max(0, Math.ceil(activeBoss.armor)),
        maxArmor: activeBoss.maxArmor,
        phase: activeBoss.bossPhase,
        phaseLabel,
      };
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      score: this.score,
      runCurrency: this.runEarnings.total,
      currencyToast: this.currencyToast,
      levelSeed: this.levelSeed,
      levelSize: this.levelSize,
      difficultyTier: this.challengeProfile.config.tier,
      activeModifiers: [...this.challengeProfile.config.modifiers],
      currencyMultiplier: this.challengeProfile.currencyMultiplier,
      sectorIndex: displaySector,
      totalSectors: totalMain,
      sectorName: currentRoom?.name ?? 'Bastel-Werkstatt',
      isSideRoom: Boolean(currentRoom?.isSideRoom),
      objectiveText,
      enemiesRemaining: roomEnemies.length,
      alertedEnemies: alertedInRoom,
      elapsedTime: this.elapsedTime,
      waveBanner: this.waveBanner,
      boss: bossHud,
      activeWeapon: this.activeWeapon,
      unlockedSlots: [...this.unlockedSlots],
      weaponSpecs: {
        blaster: { ...this.weaponSpecs.blaster },
        shotgun: { ...this.weaponSpecs.shotgun },
        mg: { ...this.weaponSpecs.mg },
      },
      ammo: {
        blaster: { ...this.ammo.blaster },
        shotgun: { ...this.ammo.shotgun },
        mg: { ...this.ammo.mg },
      },
      isReloading: this.isReloading,
      reloadProgress,
      isCrouching: this.isCrouching,
      inCover: Boolean(this.activeCover),
      coverMode: !this.activeCover ? 'none' : this.activeCover.isLowCover ? 'low' : 'high',
      isCoverPeeking: Boolean(this.activeCover && this.coverPeekAmount > 0.35),
      coverPrompt: this.coverPromptText,
      adsAmount: this.adsAmount,
      crosshairSpread: this.crosshairSpread,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      noticeText: this.noticeText,
      kills: this.kills,
      headshots: this.headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      isPointerLocked: this.isPointerLocked,
      webglLost: this.webglLost,
      miniMap: this.buildMiniMapSnapshot(),
    });
  }

  private clearDynamicEntities(): void {
    for (const enemy of this.enemies) {
      this.scene.remove(enemy.rig.root);
      enemy.rig.flashMaterials.forEach((m) => m.dispose());
    }
    this.enemies = [];
    this.enemyHitMeshes = [];

    for (const p of this.enemyProjectiles) {
      this.scene.remove(p.mesh);
    }
    this.enemyProjectiles = [];

    for (const b of this.paperBombs) {
      this.scene.remove(b.mesh);
    }
    this.paperBombs = [];

    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      (t.mesh.material as THREE.Material).dispose();
    }
    this.tracers = [];

    for (const item of this.pickups) {
      this.scene.remove(item.mesh);
    }
    this.pickups = [];

    for (const coin of this.coins) {
      this.scene.remove(coin.mesh);
    }
    this.coins = [];

    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    window.removeEventListener('wheel', this.onWheelBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.clearDynamicEntities();
    if (this.currentLevel) {
      this.scene.remove(this.currentLevel.group);
      this.currentLevel.dispose();
      this.currentLevel = null;
    }
    WEAPON_ORDER.forEach((id) => {
      this.weaponModels[id]?.dispose();
    });
    this.tracerGeo.dispose();
    this.paperBallGeo.dispose();
    this.enemyDartGeo.dispose();
    this.scrapGeo.dispose();
    this.coverMarkerMats.forEach((m) => m.dispose());
    this.coverMarkerMats = [];
    this.coverMarkerBadgeTex?.dispose();
    this.coverMarkerBadgeTex = null;
    this.materials.dispose();
    this.pmremTex?.dispose();
    this.sound.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
