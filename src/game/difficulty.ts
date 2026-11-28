import { DifficultyTierId, MissionChallengeConfig, RiskModifierId } from './types';

export interface DifficultyTierSpec {
  id: DifficultyTierId;
  label: string;
  shortDesc: string;
  currencyMultiplier: number;
  enemyHpMul: number;
  enemyDamageMul: number;
  enemyProjSpeedMul: number;
  enemyFireRateMul: number;
  baseLeadAim: number;
  grenadeCdMul: number;
  bossExtraReinforcements: number;
}

export interface RiskModifierSpec {
  id: RiskModifierId;
  label: string;
  shortDesc: string;
  currencyBonus: number; // Added onto tier currencyMultiplier (e.g. 0.25 => +25%)
}

export const DIFFICULTY_TIERS: DifficultyTierSpec[] = [
  {
    id: 'normal',
    label: 'Bastelstunde',
    shortDesc: 'Ausgewogener Einstieg für Standard-Waffen',
    currencyMultiplier: 1.0,
    enemyHpMul: 1.0,
    enemyDamageMul: 1.0,
    enemyProjSpeedMul: 1.0,
    enemyFireRateMul: 1.0,
    baseLeadAim: 0.08,
    grenadeCdMul: 1.0,
    bossExtraReinforcements: 0,
  },
  {
    id: 'hard',
    label: 'Werkstatt-Gefecht',
    shortDesc: 'Zähere Gegner (+30 % TP, +20 % Schaden)',
    currencyMultiplier: 1.35,
    enemyHpMul: 1.3,
    enemyDamageMul: 1.2,
    enemyProjSpeedMul: 1.15,
    enemyFireRateMul: 1.15,
    baseLeadAim: 0.28,
    grenadeCdMul: 0.85,
    bossExtraReinforcements: 1,
  },
  {
    id: 'nightmare',
    label: 'Karton-Alptraum',
    shortDesc: 'Endgame-Druck (+65 % TP, +45 % Schaden)',
    currencyMultiplier: 1.75,
    enemyHpMul: 1.65,
    enemyDamageMul: 1.45,
    enemyProjSpeedMul: 1.3,
    enemyFireRateMul: 1.32,
    baseLeadAim: 0.48,
    grenadeCdMul: 0.72,
    bossExtraReinforcements: 2,
  },
];

export const RISK_MODIFIERS: RiskModifierSpec[] = [
  {
    id: 'tape_armor',
    label: 'Paketband-Panzerung',
    shortDesc: 'Körpertreffer -35 % Schaden · Kopftreffer bleiben voll',
    currencyBonus: 0.25,
  },
  {
    id: 'brittle_cover',
    label: 'Mürbe Pappe',
    shortDesc: 'Karton-Deckungen brechen fast doppelt so schnell',
    currencyBonus: 0.2,
  },
  {
    id: 'scarce_medkits',
    label: 'Pflaster-Engpass',
    shortDesc: 'Kaum Hauptweg-Medkits & schwächere Heilung (+22 TP)',
    currencyBonus: 0.25,
  },
  {
    id: 'sharp_aim',
    label: 'Scharfes Auge',
    shortDesc: 'Gegner zielen vorhaltend & werfen häufiger Knäuel',
    currencyBonus: 0.2,
  },
  {
    id: 'overtime_shift',
    label: 'Überstunden-Schicht',
    shortDesc: 'Zusätzliche Gegner in jedem Kampfsektor',
    currencyBonus: 0.25,
  },
];

export const DEFAULT_CHALLENGE_CONFIG: MissionChallengeConfig = {
  tier: 'normal',
  modifiers: [],
};

const VALID_TIER_IDS: DifficultyTierId[] = ['normal', 'hard', 'nightmare'];
const VALID_MODIFIER_IDS: RiskModifierId[] = RISK_MODIFIERS.map((m) => m.id);

export function getDifficultyTierSpec(tier: DifficultyTierId): DifficultyTierSpec {
  return DIFFICULTY_TIERS.find((t) => t.id === tier) ?? DIFFICULTY_TIERS[0];
}

export function getRiskModifierSpec(id: RiskModifierId): RiskModifierSpec | undefined {
  return RISK_MODIFIERS.find((m) => m.id === id);
}

export function sanitizeChallengeConfig(raw: unknown): MissionChallengeConfig {
  if (!raw || typeof raw !== 'object') {
    return { tier: 'normal', modifiers: [] };
  }
  const obj = raw as Partial<MissionChallengeConfig>;
  const tier: DifficultyTierId =
    typeof obj.tier === 'string' && VALID_TIER_IDS.includes(obj.tier as DifficultyTierId)
      ? (obj.tier as DifficultyTierId)
      : 'normal';

  const modSet = new Set<RiskModifierId>();
  if (Array.isArray(obj.modifiers)) {
    for (const m of obj.modifiers) {
      if (typeof m === 'string' && VALID_MODIFIER_IDS.includes(m as RiskModifierId)) {
        modSet.add(m as RiskModifierId);
      }
    }
  }
  const modifiers = VALID_MODIFIER_IDS.filter((id) => modSet.has(id));
  return { tier, modifiers };
}

export interface ComputedChallengeProfile {
  config: MissionChallengeConfig;
  tierSpec: DifficultyTierSpec;
  currencyMultiplier: number;
  enemyHpMul: number;
  enemyDamageMul: number;
  enemyProjSpeedMul: number;
  enemyFireRateMul: number;
  bodyDamageMul: number;
  coverHpMul: number;
  medkitHealAmount: number;
  medkitDropChance: number;
  skipMainPathMedkits: boolean;
  leadAimFactor: number;
  grenadeCdMul: number;
  extraSectorEnemies: number;
  bossExtraReinforcements: number;
}

export function computeChallengeProfile(
  config: MissionChallengeConfig
): ComputedChallengeProfile {
  const clean = sanitizeChallengeConfig(config);
  const tierSpec = getDifficultyTierSpec(clean.tier);
  const has = (id: RiskModifierId) => clean.modifiers.includes(id);

  let modCurrencyBonus = 0;
  for (const modId of clean.modifiers) {
    const spec = getRiskModifierSpec(modId);
    if (spec) modCurrencyBonus += spec.currencyBonus;
  }

  const currencyMultiplier = Math.round((tierSpec.currencyMultiplier + modCurrencyBonus) * 100) / 100;

  return {
    config: clean,
    tierSpec,
    currencyMultiplier,
    enemyHpMul: tierSpec.enemyHpMul,
    enemyDamageMul: tierSpec.enemyDamageMul,
    enemyProjSpeedMul: tierSpec.enemyProjSpeedMul * (has('sharp_aim') ? 1.1 : 1.0),
    enemyFireRateMul: tierSpec.enemyFireRateMul,
    bodyDamageMul: has('tape_armor') ? 0.65 : 1.0,
    coverHpMul: has('brittle_cover') ? 0.52 : 1.0,
    medkitHealAmount: has('scarce_medkits') ? 22 : 30,
    medkitDropChance: has('scarce_medkits') ? 0.06 : 0.14,
    skipMainPathMedkits: has('scarce_medkits'),
    leadAimFactor: Math.min(0.85, tierSpec.baseLeadAim + (has('sharp_aim') ? 0.36 : 0)),
    grenadeCdMul: tierSpec.grenadeCdMul * (has('sharp_aim') ? 0.72 : 1.0),
    extraSectorEnemies: has('overtime_shift') ? 2 : 0,
    bossExtraReinforcements: tierSpec.bossExtraReinforcements + (has('overtime_shift') ? 1 : 0),
  };
}

export function formatMultiplier(mul: number): string {
  return `${mul.toFixed(2).replace('.', ',')}×`;
}
