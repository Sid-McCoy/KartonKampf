import { SoundProfile, WeaponId, WeaponSpec } from './types';

export type SnapSocketId =
  | 'barrel'
  | 'muzzle'
  | 'magazine'
  | 'sight'
  | 'grip'
  | 'railLeft'
  | 'railRight';

export type DesignerCategory = 'receiver' | SnapSocketId | 'finish';

export type ReceiverId = 'standard_box' | 'heavy_parcel' | 'tape_dispenser' | 'origami_frame';
export type BarrelId = 'paper_tube' | 'double_shotgun' | 'sniper_telescope' | 'gatling_quad' | 'stubby_roll';
export type MuzzleId = 'none' | 'funnel_cone' | 'tp_silencer' | 'tape_comp' | 'staple_spike';
export type MagazineId = 'cardboard_box' | 'tape_drum' | 'extended_strip' | 'rubber_spool' | 'paper_cup';
export type SightId = 'none' | 'paperclip_iron' | 'cardboard_reflex' | 'tp_scope' | 'marker_laser';
export type GripId = 'standard_grip' | 'tape_wrap_grip' | 'folding_stock' | 'clothespin_grip' | 'ruler_stock';
export type RailAccId = 'none' | 'glue_booster' | 'rubber_bundle' | 'origami_wing' | 'mini_tape_roll' | 'clip_charm';
export type WeaponFinishId = 'kraft' | 'tapeYellow' | 'markerRed' | 'matGreen' | 'newspaper' | 'midnight';

export interface WeaponBlueprint {
  name: string;
  receiver: ReceiverId;
  barrel: BarrelId;
  muzzle: MuzzleId;
  magazine: MagazineId;
  sight: SightId;
  grip: GripId;
  railLeft: RailAccId;
  railRight: RailAccId;
  finish: WeaponFinishId;
}

export type WeaponLoadout = Record<WeaponId, WeaponBlueprint>;

export interface PartMeta {
  id: string;
  name: string;
  summary: string;
  statsHint: string;
}

export interface ReceiverMeta extends PartMeta {
  id: ReceiverId;
  baseDamage: number;
  baseFireRate: number;
  baseSpread: number;
  baseRecoil: number;
  baseRange: number;
  automatic: boolean;
  /** Exact local 3D socket attachment coordinates on this receiver */
  sockets: {
    barrel: [number, number, number];
    magazine: [number, number, number];
    sight: [number, number, number];
    grip: [number, number, number];
    railLeft: [number, number, number];
    railRight: [number, number, number];
  };
}

export interface BarrelMeta extends PartMeta {
  id: BarrelId;
  length: number; // Distance forward along -Z to place the muzzle socket
  damageMul: number;
  fireRateMul: number;
  spreadAdd: number;
  recoilMul: number;
  rangeAdd: number;
  pellets: number;
  tracerColor: number;
  spinning?: boolean;
}

export interface MuzzleMeta extends PartMeta {
  id: MuzzleId;
  extraLength: number;
  damageAdd: number;
  spreadMul: number;
  recoilMul: number;
  silenced?: boolean;
}

export interface MagazineMeta extends PartMeta {
  id: MagazineId;
  magSize: number;
  maxReserve: number; // -1 for infinite
  startReserve: number;
  reloadTime: number;
  damageAdd: number;
  spinning?: boolean;
}

export interface SightMeta extends PartMeta {
  id: SightId;
  spreadMul: number;
  rangeAdd: number;
  hasLaser?: boolean;
}

export interface GripMeta extends PartMeta {
  id: GripId;
  recoilMul: number;
  reloadMul: number;
  fireRateMul: number;
}

export interface RailAccMeta extends PartMeta {
  id: RailAccId;
  damageAdd: number;
  reloadMul: number;
  spreadMul: number;
  reserveBonus: number;
  fireRateMul: number;
}

export interface FinishMeta {
  id: WeaponFinishId;
  name: string;
  swatchHex: string;
  accentHex: string;
  tintColor: number;
  accentColor: number;
  useNewspaper?: boolean;
}

export const CATEGORY_LABELS: Record<DesignerCategory, string> = {
  receiver: 'Gehäuse',
  barrel: 'Lauf',
  muzzle: 'Mündung',
  magazine: 'Magazin',
  sight: 'Visier',
  grip: 'Griff & Schaft',
  railLeft: 'Schiene L',
  railRight: 'Schiene R',
  finish: 'Finish',
};

export const DESIGNER_CATEGORIES: DesignerCategory[] = [
  'receiver',
  'barrel',
  'muzzle',
  'magazine',
  'sight',
  'grip',
  'railLeft',
  'railRight',
  'finish',
];

export const RECEIVER_PARTS: ReceiverMeta[] = [
  {
    id: 'standard_box',
    name: 'Standard-Kartongehäuse',
    summary: 'Ausgewogener Einzelschuss-Blaster mit Gummiband-Spanner',
    statsHint: 'Einzelschuss · Ausgewogen',
    baseDamage: 34,
    baseFireRate: 4.5,
    baseSpread: 0.012,
    baseRecoil: 0.095,
    baseRange: 11,
    automatic: false,
    sockets: {
      barrel: [0, 0.032, -0.31],
      magazine: [0, -0.068, -0.18],
      sight: [0, 0.072, -0.14],
      grip: [0, -0.065, 0.04],
      railLeft: [-0.062, 0.01, -0.19],
      railRight: [0.062, 0.01, -0.19],
    },
  },
  {
    id: 'heavy_parcel',
    name: 'Breit-Paket-Gehäuse',
    summary: 'Doppelwandiger Versandkarton mit hoher Schlagkraft',
    statsHint: '+Schaden · Stabil · Einzelschuss',
    baseDamage: 42,
    baseFireRate: 2.8,
    baseSpread: 0.018,
    baseRecoil: 0.13,
    baseRange: 8,
    automatic: false,
    sockets: {
      barrel: [0, 0.036, -0.32],
      magazine: [0, -0.075, -0.16],
      sight: [0, 0.082, -0.13],
      grip: [0, -0.065, 0.06],
      railLeft: [-0.086, 0.012, -0.17],
      railRight: [0.086, 0.012, -0.17],
    },
  },
  {
    id: 'tape_dispenser',
    name: 'Klebeband-Automatik',
    summary: 'Schnellfeuer-Abroller für ununterbrochenes Dauerfeuer',
    statsHint: 'Vollautomatik · Hohe Feuerrate',
    baseDamage: 21,
    baseFireRate: 9.8,
    baseSpread: 0.028,
    baseRecoil: 0.07,
    baseRange: 9,
    automatic: true,
    sockets: {
      barrel: [0, 0.025, -0.36],
      magazine: [0, -0.08, -0.22],
      sight: [0, 0.088, -0.16],
      grip: [0, -0.068, 0.07],
      railLeft: [-0.09, 0.015, -0.22],
      railRight: [0.09, 0.015, -0.22],
    },
  },
  {
    id: 'origami_frame',
    name: 'Origami-Präzisionsrahmen',
    summary: 'Schlank gefaltetes Langgehäuse für weite Kopftreffer',
    statsHint: 'Hohe Reichweite · Präzise',
    baseDamage: 46,
    baseFireRate: 2.3,
    baseSpread: 0.005,
    baseRecoil: 0.115,
    baseRange: 15,
    automatic: false,
    sockets: {
      barrel: [0, 0.03, -0.37],
      magazine: [0, -0.062, -0.18],
      sight: [0, 0.074, -0.16],
      grip: [0, -0.06, 0.07],
      railLeft: [-0.056, 0.01, -0.22],
      railRight: [0.056, 0.01, -0.22],
    },
  },
];

export const BARREL_PARTS: BarrelMeta[] = [
  {
    id: 'paper_tube',
    name: 'Standard-Pappröhre',
    summary: 'Klassische Küchenrollen-Röhre für saubere Schüsse',
    statsHint: 'Ausgewogen · 1 Projektil',
    length: 0.34,
    damageMul: 1.0,
    fireRateMul: 1.0,
    spreadAdd: 0.0,
    recoilMul: 1.0,
    rangeAdd: 0,
    pellets: 1,
    tracerColor: 0xeab308,
  },
  {
    id: 'double_shotgun',
    name: 'Doppel-Schrot-Röhren',
    summary: 'Zwei parallele Pappröhren verschießen 6 Papierkugeln gleichzeitig',
    statsHint: '6× Streuschuss · Nahkampf',
    length: 0.42,
    damageMul: 0.48,
    fireRateMul: 0.45,
    spreadAdd: 0.056,
    recoilMul: 1.55,
    rangeAdd: -3,
    pellets: 6,
    tracerColor: 0xf5f0e1,
  },
  {
    id: 'sniper_telescope',
    name: 'Fernrohr-Langlauf',
    summary: 'Extra langes Wickelrohr für enorme Durchschlagskraft',
    statsHint: '+45 % Schaden · +6 m Reichweite',
    length: 0.56,
    damageMul: 1.45,
    fireRateMul: 0.62,
    spreadAdd: -0.006,
    recoilMul: 1.25,
    rangeAdd: 6,
    pellets: 1,
    tracerColor: 0xfef08a,
  },
  {
    id: 'gatling_quad',
    name: 'Vierfach-Papp-Gatling',
    summary: 'Rotierendes 4-Röhren-Bündel für maximalen Kugelhagel',
    statsHint: '+40 % Feuerrate · Dreht sich',
    length: 0.44,
    damageMul: 0.88,
    fireRateMul: 1.4,
    spreadAdd: 0.012,
    recoilMul: 1.05,
    rangeAdd: -1,
    pellets: 1,
    tracerColor: 0xf97316,
    spinning: true,
  },
  {
    id: 'stubby_roll',
    name: 'Kurz-Stummelrohr',
    summary: 'Kompakte Toilettenpapier-Rolle für flinke Schussfolgen',
    statsHint: '+22 % Feuerrate · Nahkampf',
    length: 0.21,
    damageMul: 0.94,
    fireRateMul: 1.22,
    spreadAdd: 0.011,
    recoilMul: 0.9,
    rangeAdd: -2,
    pellets: 1,
    tracerColor: 0xfbbf24,
  },
];

export const MUZZLE_PARTS: MuzzleMeta[] = [
  {
    id: 'none',
    name: 'Ohne Aufsatz',
    summary: 'Offene Pappmündung ohne Modifikation',
    statsHint: 'Neutral',
    extraLength: 0,
    damageAdd: 0,
    spreadMul: 1.0,
    recoilMul: 1.0,
  },
  {
    id: 'funnel_cone',
    name: 'Papp-Trichter',
    summary: 'Gefalteter Schalltrichter verstärkt Nahkampf-Wucht',
    statsHint: '+5 Schaden · Breitere Streuung',
    extraLength: 0.14,
    damageAdd: 5,
    spreadMul: 1.25,
    recoilMul: 1.12,
  },
  {
    id: 'tp_silencer',
    name: 'Klorollen-Dämpfer',
    summary: 'Mit Watte gefüllte Rolle dämpft Knall und Streuung',
    statsHint: 'Leise · -22 % Streuung & Rückstoß',
    extraLength: 0.19,
    damageAdd: -2,
    spreadMul: 0.78,
    recoilMul: 0.78,
    silenced: true,
  },
  {
    id: 'tape_comp',
    name: 'Klebeband-Kompensator',
    summary: 'Geschlitzte Papp-Mündungsbremse gegen Hochschlagen',
    statsHint: '-28 % Rückstoß · -10 % Streuung',
    extraLength: 0.12,
    damageAdd: 0,
    spreadMul: 0.9,
    recoilMul: 0.72,
  },
  {
    id: 'staple_spike',
    name: 'Tacker-Klammer-Spitze',
    summary: 'Metallklammern an der Mündung erhöhen den Trefferschaden',
    statsHint: '+7 Schaden · Mehr Rückstoß',
    extraLength: 0.13,
    damageAdd: 7,
    spreadMul: 1.04,
    recoilMul: 1.15,
  },
];

export const MAGAZINE_PARTS: MagazineMeta[] = [
  {
    id: 'cardboard_box',
    name: 'Standard-Pappschachtel',
    summary: 'Zuverlässiges Kastenmagazin mit zügigem Wechsel',
    statsHint: '18 Schuss · Schnelles Nachladen',
    magSize: 18,
    maxReserve: 90,
    startReserve: 54,
    reloadTime: 1.05,
    damageAdd: 0,
  },
  {
    id: 'tape_drum',
    name: 'Klebeband-Trommel',
    summary: 'Riesige runde Papptrommel für langes Dauerfeuer',
    statsHint: '42 Schuss · Dreht mit',
    magSize: 42,
    maxReserve: 168,
    startReserve: 84,
    reloadTime: 1.75,
    damageAdd: 0,
    spinning: true,
  },
  {
    id: 'extended_strip',
    name: 'Langes Streifen-Magazin',
    summary: 'Gekrümmter Pappstreifen mit extra Kapazität',
    statsHint: '28 Schuss · Ausgewogen',
    magSize: 28,
    maxReserve: 140,
    startReserve: 84,
    reloadTime: 1.35,
    damageAdd: 0,
  },
  {
    id: 'rubber_spool',
    name: 'Endlos-Gummiband-Spule',
    summary: 'Kompakte Spule — geht in der Reserve niemals leer',
    statsHint: '14 Schuss · ∞ Reserve',
    magSize: 14,
    maxReserve: -1,
    startReserve: -1,
    reloadTime: 0.98,
    damageAdd: 0,
  },
  {
    id: 'paper_cup',
    name: 'Papierkugel-Becher',
    summary: 'Schwer gepresste Munitionskugeln für maximale Wucht',
    statsHint: '6 Schuss · +6 Schaden',
    magSize: 6,
    maxReserve: 36,
    startReserve: 24,
    reloadTime: 1.38,
    damageAdd: 6,
  },
];

export const SIGHT_PARTS: SightMeta[] = [
  {
    id: 'none',
    name: 'Ohne Visier',
    summary: 'Freie Sicht über die flache Kartonkante',
    statsHint: 'Neutral',
    spreadMul: 1.0,
    rangeAdd: 0,
  },
  {
    id: 'paperclip_iron',
    name: 'Büroklammer-Kimme',
    summary: 'Aufgebogene Büroklammer als feines Korn',
    statsHint: '-14 % Streuung · +1 m Reichweite',
    spreadMul: 0.86,
    rangeAdd: 1,
  },
  {
    id: 'cardboard_reflex',
    name: 'Karton-Reflexrahmen',
    summary: 'Quadratischer Bastelrahmen mit rotem Fadenkreuz',
    statsHint: '-24 % Streuung · +2 m Reichweite',
    spreadMul: 0.76,
    rangeAdd: 2,
  },
  {
    id: 'tp_scope',
    name: 'Klopapier-Zielfernrohr',
    summary: 'Langes Optik-Röhrchen mit Kreuzfaden für Fernziele',
    statsHint: '-40 % Streuung · +4 m Reichweite',
    spreadMul: 0.6,
    rangeAdd: 4,
  },
  {
    id: 'marker_laser',
    name: 'Filzstift-Laserpointer',
    summary: 'Roter Laserstrahl markiert das Ziel aus der Hüfte',
    statsHint: '-34 % Streuung · +3 m Reichweite',
    spreadMul: 0.66,
    rangeAdd: 3,
    hasLaser: true,
  },
];

export const GRIP_PARTS: GripMeta[] = [
  {
    id: 'standard_grip',
    name: 'Standard-Pappgriff',
    summary: 'Schlichter gefalteter Pistolengriff',
    statsHint: 'Neutral',
    recoilMul: 1.0,
    reloadMul: 1.0,
    fireRateMul: 1.0,
  },
  {
    id: 'tape_wrap_grip',
    name: 'Klebeband-Wickelgriff',
    summary: 'Griffiges gelbes Packband bändigt den Rückstoß',
    statsHint: '-16 % Rückstoß',
    recoilMul: 0.84,
    reloadMul: 0.96,
    fireRateMul: 1.0,
  },
  {
    id: 'folding_stock',
    name: 'Klapp-Schulterstütze',
    summary: 'Stabile Dreiecks-Pappstütze für ruhige Salven',
    statsHint: '-30 % Rückstoß',
    recoilMul: 0.7,
    reloadMul: 1.05,
    fireRateMul: 1.0,
  },
  {
    id: 'clothespin_grip',
    name: 'Wäscheklammer-Taktikgriff',
    summary: 'Schnellspanner-Griff für flinkes Nachladen & Abziehen',
    statsHint: '-18 % Nachladezeit · +10 % Tempo',
    recoilMul: 0.94,
    reloadMul: 0.82,
    fireRateMul: 1.1,
  },
  {
    id: 'ruler_stock',
    name: 'Holzlineal-Schaft',
    summary: 'Massiver 30-cm-Lineal-Schaft mit maximaler Ruhe',
    statsHint: '-38 % Rückstoß',
    recoilMul: 0.62,
    reloadMul: 1.08,
    fireRateMul: 0.96,
  },
];

export const RAIL_ACC_PARTS: RailAccMeta[] = [
  {
    id: 'none',
    name: 'Freier Steckplatz',
    summary: 'Kein Zubehör an dieser Seitenschiene montiert',
    statsHint: 'Leer',
    damageAdd: 0,
    reloadMul: 1.0,
    spreadMul: 1.0,
    reserveBonus: 0,
    fireRateMul: 1.0,
  },
  {
    id: 'glue_booster',
    name: 'Klebestift-Booster',
    summary: 'Mini-Klebestift-Kartusche verleiht Extra-Wucht',
    statsHint: '+4 Schaden',
    damageAdd: 4,
    reloadMul: 1.0,
    spreadMul: 1.0,
    reserveBonus: 0,
    fireRateMul: 1.0,
  },
  {
    id: 'rubber_bundle',
    name: 'Gummiband-Bündel',
    summary: 'Griffbereiter Ersatz-Pack verkürzt das Nachladen',
    statsHint: '-12 % Nachladezeit',
    damageAdd: 0,
    reloadMul: 0.88,
    spreadMul: 1.0,
    reserveBonus: 0,
    fireRateMul: 1.0,
  },
  {
    id: 'origami_wing',
    name: 'Origami-Stabilisator',
    summary: 'Gefaltete Leitflosse stabilisiert die Flugbahn',
    statsHint: '-14 % Streuung',
    damageAdd: 0,
    reloadMul: 1.0,
    spreadMul: 0.86,
    reserveBonus: 0,
    fireRateMul: 1.0,
  },
  {
    id: 'mini_tape_roll',
    name: 'Mini-Paketband-Rolle',
    summary: 'Zusätzlicher Nachschub-Halter für mehr Reserve',
    statsHint: '+25 % Reserve-Munition',
    damageAdd: 0,
    reloadMul: 1.0,
    spreadMul: 1.0,
    reserveBonus: 0.25,
    fireRateMul: 1.0,
  },
  {
    id: 'clip_charm',
    name: 'Büroklammer-Talisman',
    summary: 'Leichtgängiger Feder-Talisman beschleunigt den Abzug',
    statsHint: '+8 % Feuerrate',
    damageAdd: 0,
    reloadMul: 1.0,
    spreadMul: 1.0,
    reserveBonus: 0,
    fireRateMul: 1.08,
  },
];

export const FINISH_OPTIONS: FinishMeta[] = [
  {
    id: 'kraft',
    name: 'Kraft-Karton Natur',
    swatchHex: '#C79A6B',
    accentHex: '#EAB308',
    tintColor: 0xffffff,
    accentColor: 0xeab308,
  },
  {
    id: 'tapeYellow',
    name: 'Packband-Gelb',
    swatchHex: '#D9A726',
    accentHex: '#221A14',
    tintColor: 0xf7d774,
    accentColor: 0x261d16,
  },
  {
    id: 'markerRed',
    name: 'Filzstift-Rot',
    swatchHex: '#B8332A',
    accentHex: '#F7F1E3',
    tintColor: 0xd9665c,
    accentColor: 0xf4eee1,
  },
  {
    id: 'matGreen',
    name: 'Schneidematten-Grün',
    swatchHex: '#2F6F5E',
    accentHex: '#EAB308',
    tintColor: 0x6ea694,
    accentColor: 0xeab308,
  },
  {
    id: 'newspaper',
    name: 'Zeitungspapier',
    swatchHex: '#E4DAC6',
    accentHex: '#C82B24',
    tintColor: 0xffffff,
    accentColor: 0xc82b24,
    useNewspaper: true,
  },
  {
    id: 'midnight',
    name: 'Mitternachts-Pappe',
    swatchHex: '#3B342E',
    accentHex: '#F97316',
    tintColor: 0x5c5249,
    accentColor: 0xf97316,
  },
];

export const DEFAULT_LOADOUT: WeaponLoadout = {
  blaster: {
    name: 'Gummiband-Blaster',
    receiver: 'standard_box',
    barrel: 'paper_tube',
    muzzle: 'none',
    magazine: 'rubber_spool',
    sight: 'paperclip_iron',
    grip: 'tape_wrap_grip',
    railLeft: 'rubber_bundle',
    railRight: 'none',
    finish: 'kraft',
  },
  shotgun: {
    name: 'Papier-Schrotflinte',
    receiver: 'heavy_parcel',
    barrel: 'double_shotgun',
    muzzle: 'funnel_cone',
    magazine: 'paper_cup',
    sight: 'none',
    grip: 'folding_stock',
    railLeft: 'none',
    railRight: 'glue_booster',
    finish: 'kraft',
  },
  mg: {
    name: 'Papp-MG',
    receiver: 'tape_dispenser',
    barrel: 'gatling_quad',
    muzzle: 'tape_comp',
    magazine: 'tape_drum',
    sight: 'cardboard_reflex',
    grip: 'ruler_stock',
    railLeft: 'mini_tape_roll',
    railRight: 'clip_charm',
    finish: 'kraft',
  },
};

export interface PresetBlueprint {
  id: string;
  label: string;
  blueprint: WeaponBlueprint;
}

export const PRESET_BLUEPRINTS: PresetBlueprint[] = [
  { id: 'classic_blaster', label: 'Gummiband-Blaster', blueprint: DEFAULT_LOADOUT.blaster },
  { id: 'classic_shotgun', label: 'Papier-Schrotflinte', blueprint: DEFAULT_LOADOUT.shotgun },
  { id: 'classic_mg', label: 'Papp-MG', blueprint: DEFAULT_LOADOUT.mg },
  {
    id: 'origami_sniper',
    label: 'Origami-Sniper',
    blueprint: {
      name: 'Origami-Sniper',
      receiver: 'origami_frame',
      barrel: 'sniper_telescope',
      muzzle: 'tp_silencer',
      magazine: 'paper_cup',
      sight: 'tp_scope',
      grip: 'ruler_stock',
      railLeft: 'origami_wing',
      railRight: 'origami_wing',
      finish: 'newspaper',
    },
  },
  {
    id: 'stealth_smg',
    label: 'Klebeband-Flitzer',
    blueprint: {
      name: 'Klebeband-Flitzer',
      receiver: 'tape_dispenser',
      barrel: 'stubby_roll',
      muzzle: 'tp_silencer',
      magazine: 'extended_strip',
      sight: 'marker_laser',
      grip: 'clothespin_grip',
      railLeft: 'rubber_bundle',
      railRight: 'clip_charm',
      finish: 'matGreen',
    },
  },
];

export function getReceiverMeta(id: ReceiverId): ReceiverMeta {
  return RECEIVER_PARTS.find((p) => p.id === id) ?? RECEIVER_PARTS[0];
}
export function getBarrelMeta(id: BarrelId): BarrelMeta {
  return BARREL_PARTS.find((p) => p.id === id) ?? BARREL_PARTS[0];
}
export function getMuzzleMeta(id: MuzzleId): MuzzleMeta {
  return MUZZLE_PARTS.find((p) => p.id === id) ?? MUZZLE_PARTS[0];
}
export function getMagazineMeta(id: MagazineId): MagazineMeta {
  return MAGAZINE_PARTS.find((p) => p.id === id) ?? MAGAZINE_PARTS[0];
}
export function getSightMeta(id: SightId): SightMeta {
  return SIGHT_PARTS.find((p) => p.id === id) ?? SIGHT_PARTS[0];
}
export function getGripMeta(id: GripId): GripMeta {
  return GRIP_PARTS.find((p) => p.id === id) ?? GRIP_PARTS[0];
}
export function getRailAccMeta(id: RailAccId): RailAccMeta {
  return RAIL_ACC_PARTS.find((p) => p.id === id) ?? RAIL_ACC_PARTS[0];
}
export function getFinishMeta(id: WeaponFinishId): FinishMeta {
  return FINISH_OPTIONS.find((p) => p.id === id) ?? FINISH_OPTIONS[0];
}

export function computeWeaponSpec(blueprint: WeaponBlueprint, slotId: WeaponId): WeaponSpec {
  const rec = getReceiverMeta(blueprint.receiver);
  const bar = getBarrelMeta(blueprint.barrel);
  const muz = getMuzzleMeta(blueprint.muzzle);
  const mag = getMagazineMeta(blueprint.magazine);
  const sgt = getSightMeta(blueprint.sight);
  const grp = getGripMeta(blueprint.grip);
  const accL = getRailAccMeta(blueprint.railLeft);
  const accR = getRailAccMeta(blueprint.railRight);

  const slotNum: 1 | 2 | 3 = slotId === 'blaster' ? 1 : slotId === 'shotgun' ? 2 : 3;

  const pellets = bar.pellets;
  const rawDamage =
    (rec.baseDamage + mag.damageAdd + muz.damageAdd + accL.damageAdd + accR.damageAdd) *
    bar.damageMul;
  // Scale down per-pellet bonus gently for shotgun so 6 pellets stay punchy yet balanced
  const damage = Math.max(8, Math.round(rawDamage));

  const fireRate = Number(
    Math.max(
      0.85,
      Math.min(15, rec.baseFireRate * bar.fireRateMul * grp.fireRateMul * accL.fireRateMul * accR.fireRateMul)
    ).toFixed(2)
  );

  const spread = Math.max(
    0.0025,
    Math.min(
      0.11,
      (rec.baseSpread + bar.spreadAdd) * muz.spreadMul * sgt.spreadMul * accL.spreadMul * accR.spreadMul
    )
  );

  const recoilKick = Math.max(
    0.035,
    Math.min(0.28, rec.baseRecoil * bar.recoilMul * muz.recoilMul * grp.recoilMul)
  );

  const recoilPitch = recoilKick * 0.26;

  const reloadTime = Number(
    Math.max(0.55, Math.min(2.6, mag.reloadTime * grp.reloadMul * accL.reloadMul * accR.reloadMul)).toFixed(2)
  );

  // Calibrated to workshop room scale: max sniper build reaches 25 m effective / 38 m max (2 full rooms + passage)
  const range = Math.max(5, Math.min(25, rec.baseRange + bar.rangeAdd + sgt.rangeAdd));
  const maxRange = Math.max(11, Math.min(38, Math.round(range * 1.35 + 4)));
  const minDamageFactor =
    pellets > 1
      ? 0.28
      : bar.id === 'sniper_telescope' || rec.id === 'origami_frame'
      ? 0.65
      : 0.42;

  const reserveMul = 1 + accL.reserveBonus + accR.reserveBonus;
  const maxReserve = mag.maxReserve === -1 ? -1 : Math.round(mag.maxReserve * reserveMul);
  const startReserve = mag.startReserve === -1 ? -1 : Math.round(mag.startReserve * reserveMul);

  let soundProfile: SoundProfile = 'blaster';
  if (muz.silenced) {
    soundProfile = 'silenced';
  } else if (pellets > 1) {
    soundProfile = 'shotgun';
  } else if (rec.automatic) {
    soundProfile = 'mg';
  } else if (bar.id === 'sniper_telescope' || rec.id === 'origami_frame') {
    soundProfile = 'sniper';
  }

  const trimmedName = blueprint.name.trim() || `Custom Slot ${slotNum}`;
  const shortName = trimmedName.length > 13 ? `${trimmedName.slice(0, 12)}…` : trimmedName;

  const modeLabel = rec.automatic ? 'Vollauto' : 'Einzel';
  const pelletLabel = pellets > 1 ? `${pellets}× Streu` : `${damage} DMG`;
  const description = `${modeLabel} · ${pelletLabel} · ${mag.magSize} Mag`;

  return {
    id: slotId,
    slot: slotNum,
    name: trimmedName,
    shortName,
    description,
    magSize: mag.magSize,
    maxReserve,
    startReserve,
    fireRate,
    reloadTime,
    damage,
    pellets,
    spread,
    automatic: rec.automatic,
    recoilKick,
    recoilPitch,
    range,
    maxRange,
    minDamageFactor,
    tracerColor: bar.tracerColor,
    soundProfile,
  };
}

/** Smooth linear damage falloff beyond effective weapon range down to minDamageFactor at maxRange. */
export function computeDistanceDamageFactor(spec: WeaponSpec, distance: number): number {
  if (distance <= spec.range) return 1.0;
  if (distance >= spec.maxRange) return spec.minDamageFactor;
  const span = Math.max(1, spec.maxRange - spec.range);
  const t = (distance - spec.range) / span;
  return 1 - t * (1 - spec.minDamageFactor);
}

export function computeLoadoutSpecs(loadout: WeaponLoadout): Record<WeaponId, WeaponSpec> {
  return {
    blaster: computeWeaponSpec(loadout.blaster, 'blaster'),
    shotgun: computeWeaponSpec(loadout.shotgun, 'shotgun'),
    mg: computeWeaponSpec(loadout.mg, 'mg'),
  };
}

export function createRandomBlueprint(): WeaponBlueprint {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const adjectives = ['Turbo', 'Karton', 'Origami', 'Klebeband', 'Tacker', 'Bastel', 'Papier'];
  const nouns = ['Feger', 'Werfer', 'Blaster', 'Knaller', 'Schreck', 'Splitter'];

  return {
    name: `${pick(adjectives)}-${pick(nouns)}`,
    receiver: pick(RECEIVER_PARTS).id,
    barrel: pick(BARREL_PARTS).id,
    muzzle: pick(MUZZLE_PARTS).id,
    magazine: pick(MAGAZINE_PARTS).id,
    sight: pick(SIGHT_PARTS).id,
    grip: pick(GRIP_PARTS).id,
    railLeft: pick(RAIL_ACC_PARTS).id,
    railRight: pick(RAIL_ACC_PARTS).id,
    finish: pick(FINISH_OPTIONS).id,
  };
}

const LOADOUT_STORAGE_KEY = 'kartonkampf_loadout_v1';

function sanitizeBlueprint(raw: Partial<WeaponBlueprint> | undefined, fallback: WeaponBlueprint): WeaponBlueprint {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 26) : fallback.name,
    receiver: RECEIVER_PARTS.some((p) => p.id === raw.receiver) ? (raw.receiver as ReceiverId) : fallback.receiver,
    barrel: BARREL_PARTS.some((p) => p.id === raw.barrel) ? (raw.barrel as BarrelId) : fallback.barrel,
    muzzle: MUZZLE_PARTS.some((p) => p.id === raw.muzzle) ? (raw.muzzle as MuzzleId) : fallback.muzzle,
    magazine: MAGAZINE_PARTS.some((p) => p.id === raw.magazine) ? (raw.magazine as MagazineId) : fallback.magazine,
    sight: SIGHT_PARTS.some((p) => p.id === raw.sight) ? (raw.sight as SightId) : fallback.sight,
    grip: GRIP_PARTS.some((p) => p.id === raw.grip) ? (raw.grip as GripId) : fallback.grip,
    railLeft: RAIL_ACC_PARTS.some((p) => p.id === raw.railLeft) ? (raw.railLeft as RailAccId) : fallback.railLeft,
    railRight: RAIL_ACC_PARTS.some((p) => p.id === raw.railRight) ? (raw.railRight as RailAccId) : fallback.railRight,
    finish: FINISH_OPTIONS.some((p) => p.id === raw.finish) ? (raw.finish as WeaponFinishId) : fallback.finish,
  };
}

export function loadWeaponLoadout(): WeaponLoadout {
  try {
    const raw = localStorage.getItem(LOADOUT_STORAGE_KEY);
    if (!raw) {
      return {
        blaster: { ...DEFAULT_LOADOUT.blaster },
        shotgun: { ...DEFAULT_LOADOUT.shotgun },
        mg: { ...DEFAULT_LOADOUT.mg },
      };
    }
    const parsed = JSON.parse(raw) as Partial<WeaponLoadout>;
    return {
      blaster: sanitizeBlueprint(parsed.blaster, DEFAULT_LOADOUT.blaster),
      shotgun: sanitizeBlueprint(parsed.shotgun, DEFAULT_LOADOUT.shotgun),
      mg: sanitizeBlueprint(parsed.mg, DEFAULT_LOADOUT.mg),
    };
  } catch {
    return {
      blaster: { ...DEFAULT_LOADOUT.blaster },
      shotgun: { ...DEFAULT_LOADOUT.shotgun },
      mg: { ...DEFAULT_LOADOUT.mg },
    };
  }
}

export function saveWeaponLoadout(loadout: WeaponLoadout): void {
  try {
    localStorage.setItem(LOADOUT_STORAGE_KEY, JSON.stringify(loadout));
  } catch {
    // Ignore storage quota errors
  }
}
