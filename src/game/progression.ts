import { DEFAULT_CHALLENGE_CONFIG, sanitizeChallengeConfig } from './difficulty';
import {
  GlobalSettings,
  MissionChallengeConfig,
  RunSummaryResult,
  WEAPON_ORDER,
  WeaponId,
} from './types';
import {
  BARREL_PARTS,
  BarrelId,
  DesignerCategory,
  FINISH_OPTIONS,
  GRIP_PARTS,
  GripId,
  MAGAZINE_PARTS,
  MagazineId,
  MUZZLE_PARTS,
  MuzzleId,
  PRESET_BLUEPRINTS,
  PresetBlueprint,
  RAIL_ACC_PARTS,
  RailAccId,
  RECEIVER_PARTS,
  ReceiverId,
  SIGHT_PARTS,
  SightId,
  WeaponBlueprint,
  WeaponFinishId,
  WeaponLoadout,
} from './weaponCatalog';

export type SaveSlotId = 1 | 2 | 3;

export const SAVE_SLOT_IDS: SaveSlotId[] = [1, 2, 3];

export interface UnlockedInventory {
  receiver: ReceiverId[];
  barrel: BarrelId[];
  muzzle: MuzzleId[];
  magazine: MagazineId[];
  sight: SightId[];
  grip: GripId[];
  rail: RailAccId[]; // Shared between railLeft & railRight
  finish: WeaponFinishId[];
}

export interface SaveSlotStats {
  bestScore: number;
  bestTimeSec: number | null;
  bestSector: number;
  runsPlayed: number;
  victories: number;
  totalKills: number;
}

export interface SaveSlotData {
  slotId: SaveSlotId;
  createdAt: number;
  lastPlayedAt: number;
  currency: number;
  lifetimeCurrencyEarned: number;
  unlockedSlots: WeaponId[];
  unlockedParts: UnlockedInventory;
  loadout: WeaponLoadout;
  challenge: MissionChallengeConfig;
  stats: SaveSlotStats;
}

export interface SaveStore {
  version: 1;
  activeSlotId: SaveSlotId | null;
  slots: Record<SaveSlotId, SaveSlotData | null>;
}

// ==================== Long-Term Tiered Shop Pricing (Papp-Taler) ====================

export const SLOT_PRICES: Record<WeaponId, number> = {
  blaster: 0,
  shotgun: 900,
  mg: 2200,
};

export const RECEIVER_PRICES: Record<ReceiverId, number> = {
  standard_box: 0,
  heavy_parcel: 680,
  tape_dispenser: 1150,
  origami_frame: 1350,
};

export const BARREL_PRICES: Record<BarrelId, number> = {
  paper_tube: 0,
  stubby_roll: 320,
  double_shotgun: 780,
  sniper_telescope: 1250,
  gatling_quad: 1550,
};

export const MUZZLE_PRICES: Record<MuzzleId, number> = {
  none: 0,
  funnel_cone: 240,
  tape_comp: 520,
  staple_spike: 640,
  tp_silencer: 760,
};

export const MAGAZINE_PRICES: Record<MagazineId, number> = {
  cardboard_box: 0,
  paper_cup: 340,
  extended_strip: 560,
  tape_drum: 1100,
  rubber_spool: 1450,
};

export const SIGHT_PRICES: Record<SightId, number> = {
  none: 0,
  paperclip_iron: 220,
  cardboard_reflex: 540,
  marker_laser: 860,
  tp_scope: 1180,
};

export const GRIP_PRICES: Record<GripId, number> = {
  standard_grip: 0,
  tape_wrap_grip: 260,
  clothespin_grip: 580,
  folding_stock: 690,
  ruler_stock: 1050,
};

export const RAIL_PRICES: Record<RailAccId, number> = {
  none: 0,
  clip_charm: 280,
  rubber_bundle: 360,
  mini_tape_roll: 520,
  origami_wing: 620,
  glue_booster: 840,
};

export const FINISH_PRICES: Record<WeaponFinishId, number> = {
  kraft: 0,
  tapeYellow: 250,
  markerRed: 350,
  matGreen: 580,
  newspaper: 820,
  midnight: 1200,
};

export const TOTAL_UNLOCKABLE_UPGRADES =
  (RECEIVER_PARTS.length - 1) +
  (BARREL_PARTS.length - 1) +
  (MUZZLE_PARTS.length - 1) +
  (MAGAZINE_PARTS.length - 1) +
  (SIGHT_PARTS.length - 1) +
  (GRIP_PARTS.length - 1) +
  (RAIL_ACC_PARTS.length - 1) +
  (FINISH_OPTIONS.length - 1) +
  (WEAPON_ORDER.length - 1);

export function createStarterBlueprint(name = 'Standard-Blaster'): WeaponBlueprint {
  return {
    name,
    receiver: 'standard_box',
    barrel: 'paper_tube',
    muzzle: 'none',
    magazine: 'cardboard_box',
    sight: 'none',
    grip: 'standard_grip',
    railLeft: 'none',
    railRight: 'none',
    finish: 'kraft',
  };
}

export function createStarterLoadout(): WeaponLoadout {
  return {
    blaster: createStarterBlueprint('Standard-Blaster'),
    shotgun: createStarterBlueprint('Bastel-Waffe 2'),
    mg: createStarterBlueprint('Bastel-Waffe 3'),
  };
}

export function createStarterInventory(): UnlockedInventory {
  return {
    receiver: ['standard_box'],
    barrel: ['paper_tube'],
    muzzle: ['none'],
    magazine: ['cardboard_box'],
    sight: ['none'],
    grip: ['standard_grip'],
    rail: ['none'],
    finish: ['kraft'],
  };
}

export function createNewSaveSlot(slotId: SaveSlotId): SaveSlotData {
  const now = Date.now();
  return {
    slotId,
    createdAt: now,
    lastPlayedAt: now,
    currency: 0,
    lifetimeCurrencyEarned: 0,
    unlockedSlots: ['blaster'],
    unlockedParts: createStarterInventory(),
    loadout: createStarterLoadout(),
    challenge: { ...DEFAULT_CHALLENGE_CONFIG, modifiers: [] },
    stats: {
      bestScore: 0,
      bestTimeSec: null,
      bestSector: 1,
      runsPlayed: 0,
      victories: 0,
      totalKills: 0,
    },
  };
}

export function getPartPrice(category: DesignerCategory, partId: string): number {
  switch (category) {
    case 'receiver':
      return RECEIVER_PRICES[partId as ReceiverId] ?? 0;
    case 'barrel':
      return BARREL_PRICES[partId as BarrelId] ?? 0;
    case 'muzzle':
      return MUZZLE_PRICES[partId as MuzzleId] ?? 0;
    case 'magazine':
      return MAGAZINE_PRICES[partId as MagazineId] ?? 0;
    case 'sight':
      return SIGHT_PRICES[partId as SightId] ?? 0;
    case 'grip':
      return GRIP_PRICES[partId as GripId] ?? 0;
    case 'railLeft':
    case 'railRight':
      return RAIL_PRICES[partId as RailAccId] ?? 0;
    case 'finish':
      return FINISH_PRICES[partId as WeaponFinishId] ?? 0;
  }
}

export function getSlotPrice(slotId: WeaponId): number {
  return SLOT_PRICES[slotId] ?? 0;
}

export function isPartUnlocked(
  inv: UnlockedInventory,
  category: DesignerCategory,
  partId: string
): boolean {
  switch (category) {
    case 'receiver':
      return inv.receiver.includes(partId as ReceiverId);
    case 'barrel':
      return inv.barrel.includes(partId as BarrelId);
    case 'muzzle':
      return inv.muzzle.includes(partId as MuzzleId);
    case 'magazine':
      return inv.magazine.includes(partId as MagazineId);
    case 'sight':
      return inv.sight.includes(partId as SightId);
    case 'grip':
      return inv.grip.includes(partId as GripId);
    case 'railLeft':
    case 'railRight':
      return inv.rail.includes(partId as RailAccId);
    case 'finish':
      return inv.finish.includes(partId as WeaponFinishId);
  }
}

export function isSlotUnlocked(save: SaveSlotData, slotId: WeaponId): boolean {
  return save.unlockedSlots.includes(slotId);
}

export function countUnlockedUpgrades(save: SaveSlotData): {
  unlocked: number;
  total: number;
} {
  const inv = save.unlockedParts;
  const unlocked =
    Math.max(0, inv.receiver.length - 1) +
    Math.max(0, inv.barrel.length - 1) +
    Math.max(0, inv.muzzle.length - 1) +
    Math.max(0, inv.magazine.length - 1) +
    Math.max(0, inv.sight.length - 1) +
    Math.max(0, inv.grip.length - 1) +
    Math.max(0, inv.rail.length - 1) +
    Math.max(0, inv.finish.length - 1) +
    Math.max(0, save.unlockedSlots.length - 1);
  return { unlocked, total: TOTAL_UNLOCKABLE_UPGRADES };
}

export function unlockPartInSave(
  save: SaveSlotData,
  category: DesignerCategory,
  partId: string
): SaveSlotData | null {
  if (isPartUnlocked(save.unlockedParts, category, partId)) {
    return save;
  }
  const price = getPartPrice(category, partId);
  if (save.currency < price) {
    return null;
  }

  const inv: UnlockedInventory = {
    receiver: [...save.unlockedParts.receiver],
    barrel: [...save.unlockedParts.barrel],
    muzzle: [...save.unlockedParts.muzzle],
    magazine: [...save.unlockedParts.magazine],
    sight: [...save.unlockedParts.sight],
    grip: [...save.unlockedParts.grip],
    rail: [...save.unlockedParts.rail],
    finish: [...save.unlockedParts.finish],
  };

  switch (category) {
    case 'receiver':
      inv.receiver.push(partId as ReceiverId);
      break;
    case 'barrel':
      inv.barrel.push(partId as BarrelId);
      break;
    case 'muzzle':
      inv.muzzle.push(partId as MuzzleId);
      break;
    case 'magazine':
      inv.magazine.push(partId as MagazineId);
      break;
    case 'sight':
      inv.sight.push(partId as SightId);
      break;
    case 'grip':
      inv.grip.push(partId as GripId);
      break;
    case 'railLeft':
    case 'railRight':
      inv.rail.push(partId as RailAccId);
      break;
    case 'finish':
      inv.finish.push(partId as WeaponFinishId);
      break;
  }

  return {
    ...save,
    currency: save.currency - price,
    lastPlayedAt: Date.now(),
    unlockedParts: inv,
  };
}

export function unlockSlotInSave(
  save: SaveSlotData,
  slotId: WeaponId
): SaveSlotData | null {
  if (save.unlockedSlots.includes(slotId)) {
    return save;
  }
  const price = getSlotPrice(slotId);
  if (save.currency < price) {
    return null;
  }
  const nextSlots = WEAPON_ORDER.filter(
    (id) => save.unlockedSlots.includes(id) || id === slotId
  );
  return {
    ...save,
    currency: save.currency - price,
    lastPlayedAt: Date.now(),
    unlockedSlots: nextSlots,
  };
}

export function sanitizeBlueprintForUnlocks(
  bp: Partial<WeaponBlueprint> | undefined,
  inv: UnlockedInventory,
  fallbackName: string
): WeaponBlueprint {
  const starter = createStarterBlueprint(fallbackName);
  if (!bp || typeof bp !== 'object') return starter;
  return {
    name: typeof bp.name === 'string' && bp.name.trim() ? bp.name.slice(0, 26) : starter.name,
    receiver:
      bp.receiver && inv.receiver.includes(bp.receiver) ? bp.receiver : starter.receiver,
    barrel: bp.barrel && inv.barrel.includes(bp.barrel) ? bp.barrel : starter.barrel,
    muzzle: bp.muzzle && inv.muzzle.includes(bp.muzzle) ? bp.muzzle : starter.muzzle,
    magazine:
      bp.magazine && inv.magazine.includes(bp.magazine) ? bp.magazine : starter.magazine,
    sight: bp.sight && inv.sight.includes(bp.sight) ? bp.sight : starter.sight,
    grip: bp.grip && inv.grip.includes(bp.grip) ? bp.grip : starter.grip,
    railLeft:
      bp.railLeft && inv.rail.includes(bp.railLeft) ? bp.railLeft : starter.railLeft,
    railRight:
      bp.railRight && inv.rail.includes(bp.railRight) ? bp.railRight : starter.railRight,
    finish: bp.finish && inv.finish.includes(bp.finish) ? bp.finish : starter.finish,
  };
}

export function createRandomUnlockedBlueprint(inv: UnlockedInventory): WeaponBlueprint {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const adjectives = ['Turbo', 'Karton', 'Origami', 'Klebeband', 'Tacker', 'Bastel', 'Papier'];
  const nouns = ['Feger', 'Werfer', 'Blaster', 'Knaller', 'Schreck', 'Splitter'];

  return {
    name: `${pick(adjectives)}-${pick(nouns)}`,
    receiver: pick(inv.receiver),
    barrel: pick(inv.barrel),
    muzzle: pick(inv.muzzle),
    magazine: pick(inv.magazine),
    sight: pick(inv.sight),
    grip: pick(inv.grip),
    railLeft: pick(inv.rail),
    railRight: pick(inv.rail),
    finish: pick(inv.finish),
  };
}

export interface PresetOwnershipInfo {
  ownedCount: number;
  totalCount: number;
  fullyUnlocked: boolean;
}

export function getPresetOwnership(
  preset: PresetBlueprint,
  inv: UnlockedInventory
): PresetOwnershipInfo {
  const bp = preset.blueprint;
  const checks = [
    isPartUnlocked(inv, 'receiver', bp.receiver),
    isPartUnlocked(inv, 'barrel', bp.barrel),
    isPartUnlocked(inv, 'muzzle', bp.muzzle),
    isPartUnlocked(inv, 'magazine', bp.magazine),
    isPartUnlocked(inv, 'sight', bp.sight),
    isPartUnlocked(inv, 'grip', bp.grip),
    isPartUnlocked(inv, 'railLeft', bp.railLeft),
    isPartUnlocked(inv, 'railRight', bp.railRight),
    isPartUnlocked(inv, 'finish', bp.finish),
  ];
  const ownedCount = checks.filter(Boolean).length;
  return {
    ownedCount,
    totalCount: checks.length,
    fullyUnlocked: ownedCount === checks.length,
  };
}

export function applyOwnedPartsFromPreset(
  preset: PresetBlueprint,
  inv: UnlockedInventory,
  current: WeaponBlueprint
): { blueprint: WeaponBlueprint; appliedCount: number; totalCount: number } {
  const bp = preset.blueprint;
  let appliedCount = 0;

  const pickPart = <T extends string>(cat: DesignerCategory, target: T, fallback: T): T => {
    if (isPartUnlocked(inv, cat, target)) {
      appliedCount += 1;
      return target;
    }
    return fallback;
  };

  const next: WeaponBlueprint = {
    name: bp.name,
    receiver: pickPart('receiver', bp.receiver, current.receiver),
    barrel: pickPart('barrel', bp.barrel, current.barrel),
    muzzle: pickPart('muzzle', bp.muzzle, current.muzzle),
    magazine: pickPart('magazine', bp.magazine, current.magazine),
    sight: pickPart('sight', bp.sight, current.sight),
    grip: pickPart('grip', bp.grip, current.grip),
    railLeft: pickPart('railLeft', bp.railLeft, current.railLeft),
    railRight: pickPart('railRight', bp.railRight, current.railRight),
    finish: pickPart('finish', bp.finish, current.finish),
  };

  return { blueprint: next, appliedCount, totalCount: 9 };
}

export function applyRunResultToSave(
  save: SaveSlotData,
  result: RunSummaryResult
): { updated: SaveSlotData; isNewRecord: boolean } {
  const prevStats = save.stats;
  const isNewRecord =
    result.score > prevStats.bestScore ||
    (result.victory &&
      (prevStats.bestTimeSec === null || result.elapsedTime < prevStats.bestTimeSec));

  const earned = Math.max(0, Math.round(result.earnings.total));

  const updated: SaveSlotData = {
    ...save,
    lastPlayedAt: Date.now(),
    currency: save.currency + earned,
    lifetimeCurrencyEarned: save.lifetimeCurrencyEarned + earned,
    stats: {
      bestScore: Math.max(prevStats.bestScore, result.score),
      bestSector: Math.max(prevStats.bestSector, result.sector),
      bestTimeSec: result.victory
        ? prevStats.bestTimeSec === null
          ? result.elapsedTime
          : Math.min(prevStats.bestTimeSec, result.elapsedTime)
        : prevStats.bestTimeSec,
      runsPlayed: prevStats.runsPlayed + 1,
      victories: prevStats.victories + (result.victory ? 1 : 0),
      totalKills: prevStats.totalKills + result.kills,
    },
  };

  return { updated, isNewRecord };
}

// ==================== LocalStorage Persistence ====================

const SAVES_STORAGE_KEY = 'kartonkampf_saves_v1';
const SETTINGS_STORAGE_KEY = 'kartonkampf_settings_v1';
const LEGACY_STATS_KEY = 'kartonkampf_stats_v2';

export const DEFAULT_SETTINGS: GlobalSettings = {
  sensitivity: 1.0,
  muted: false,
};

export function loadGlobalSettings(): GlobalSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GlobalSettings>;
      return {
        sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : 1.0,
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      };
    }
    // Migrate sensitivity/muted from legacy stats if available
    const legacy = localStorage.getItem(LEGACY_STATS_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<GlobalSettings>;
      return {
        sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : 1.0,
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveGlobalSettings(settings: GlobalSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

function sanitizeInventory(raw: Partial<UnlockedInventory> | undefined): UnlockedInventory {
  const starter = createStarterInventory();
  if (!raw || typeof raw !== 'object') return starter;

  const dedupeValid = <T extends string>(
    list: unknown,
    validIds: readonly T[],
    mustInclude: T
  ): T[] => {
    const out = new Set<T>([mustInclude]);
    if (Array.isArray(list)) {
      for (const item of list) {
        if (typeof item === 'string' && validIds.includes(item as T)) {
          out.add(item as T);
        }
      }
    }
    return Array.from(out);
  };

  return {
    receiver: dedupeValid(raw.receiver, RECEIVER_PARTS.map((p) => p.id), 'standard_box'),
    barrel: dedupeValid(raw.barrel, BARREL_PARTS.map((p) => p.id), 'paper_tube'),
    muzzle: dedupeValid(raw.muzzle, MUZZLE_PARTS.map((p) => p.id), 'none'),
    magazine: dedupeValid(raw.magazine, MAGAZINE_PARTS.map((p) => p.id), 'cardboard_box'),
    sight: dedupeValid(raw.sight, SIGHT_PARTS.map((p) => p.id), 'none'),
    grip: dedupeValid(raw.grip, GRIP_PARTS.map((p) => p.id), 'standard_grip'),
    rail: dedupeValid(raw.rail, RAIL_ACC_PARTS.map((p) => p.id), 'none'),
    finish: dedupeValid(raw.finish, FINISH_OPTIONS.map((p) => p.id), 'kraft'),
  };
}

function sanitizeSaveSlot(raw: unknown, slotId: SaveSlotId): SaveSlotData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SaveSlotData>;
  const inv = sanitizeInventory(obj.unlockedParts);
  const unlockedSlots = WEAPON_ORDER.filter(
    (id) => id === 'blaster' || (Array.isArray(obj.unlockedSlots) && obj.unlockedSlots.includes(id))
  );
  const rawLoadout = obj.loadout as Partial<WeaponLoadout> | undefined;
  const loadout: WeaponLoadout = {
    blaster: sanitizeBlueprintForUnlocks(rawLoadout?.blaster, inv, 'Standard-Blaster'),
    shotgun: sanitizeBlueprintForUnlocks(rawLoadout?.shotgun, inv, 'Bastel-Waffe 2'),
    mg: sanitizeBlueprintForUnlocks(rawLoadout?.mg, inv, 'Bastel-Waffe 3'),
  };
  const rawStats = obj.stats as Partial<SaveSlotStats> | undefined;
  return {
    slotId,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    lastPlayedAt: typeof obj.lastPlayedAt === 'number' ? obj.lastPlayedAt : Date.now(),
    currency: typeof obj.currency === 'number' && obj.currency >= 0 ? Math.floor(obj.currency) : 0,
    lifetimeCurrencyEarned:
      typeof obj.lifetimeCurrencyEarned === 'number' && obj.lifetimeCurrencyEarned >= 0
        ? Math.floor(obj.lifetimeCurrencyEarned)
        : 0,
    unlockedSlots,
    unlockedParts: inv,
    loadout,
    challenge: sanitizeChallengeConfig(obj.challenge),
    stats: {
      bestScore: typeof rawStats?.bestScore === 'number' ? rawStats.bestScore : 0,
      bestTimeSec: typeof rawStats?.bestTimeSec === 'number' ? rawStats.bestTimeSec : null,
      bestSector: typeof rawStats?.bestSector === 'number' ? rawStats.bestSector : 1,
      runsPlayed: typeof rawStats?.runsPlayed === 'number' ? rawStats.runsPlayed : 0,
      victories: typeof rawStats?.victories === 'number' ? rawStats.victories : 0,
      totalKills: typeof rawStats?.totalKills === 'number' ? rawStats.totalKills : 0,
    },
  };
}

export function loadSaveStore(): SaveStore {
  const empty: SaveStore = {
    version: 1,
    activeSlotId: null,
    slots: { 1: null, 2: null, 3: null },
  };
  try {
    const raw = localStorage.getItem(SAVES_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<SaveStore>;
    const slots: Record<SaveSlotId, SaveSlotData | null> = {
      1: sanitizeSaveSlot(parsed.slots?.[1], 1),
      2: sanitizeSaveSlot(parsed.slots?.[2], 2),
      3: sanitizeSaveSlot(parsed.slots?.[3], 3),
    };
    let activeSlotId: SaveSlotId | null = null;
    if (
      (parsed.activeSlotId === 1 || parsed.activeSlotId === 2 || parsed.activeSlotId === 3) &&
      slots[parsed.activeSlotId] !== null
    ) {
      activeSlotId = parsed.activeSlotId;
    } else {
      activeSlotId = getMostRecentSlotId({ version: 1, activeSlotId: null, slots });
    }
    return { version: 1, activeSlotId, slots };
  } catch {
    return empty;
  }
}

export function persistSaveStore(store: SaveStore): void {
  try {
    localStorage.setItem(SAVES_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function getMostRecentSlotId(store: SaveStore): SaveSlotId | null {
  let bestId: SaveSlotId | null = null;
  let bestTime = -1;
  for (const id of SAVE_SLOT_IDS) {
    const slot = store.slots[id];
    if (slot && slot.lastPlayedAt > bestTime) {
      bestTime = slot.lastPlayedAt;
      bestId = id;
    }
  }
  return bestId;
}

export function findFirstEmptySlotId(store: SaveStore): SaveSlotId | null {
  for (const id of SAVE_SLOT_IDS) {
    if (store.slots[id] === null) return id;
  }
  return null;
}

// Re-export PRESET_BLUEPRINTS count reference if needed
export { PRESET_BLUEPRINTS };
