import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  RotateCcw,
  Wrench,
  Dices,
  Coins,
  Lock,
  BookOpen,
  Check,
  ShieldAlert,
  Compass,
  Crosshair,
  Keyboard,
  SlidersHorizontal,
  ChevronRight,
} from 'lucide-react';
import {
  DifficultyTierId,
  GamePhase,
  GlobalSettings,
  LevelSize,
  MissionChallengeConfig,
  RiskModifierId,
  RunSummaryResult,
  WEAPON_ORDER,
  WeaponId,
  WeaponSpec,
} from '../game/types';
import {
  DIFFICULTY_TIERS,
  RISK_MODIFIERS,
  computeChallengeProfile,
  formatMultiplier,
  getDifficultyTierSpec,
} from '../game/difficulty';
import {
  countUnlockedUpgrades,
  getSlotPrice,
  SaveSlotData,
} from '../game/progression';
import {
  CoffeeStain,
  HandUnderline,
  InkSmudge,
  Paperclip,
  RubberStamp,
  TapeStrip,
} from './CraftPaperUI';

export interface RunSummaryWithRecord extends RunSummaryResult {
  isNewRecord: boolean;
  newBalance: number;
}

interface MenuOverlaysProps {
  phase: GamePhase;
  saveSlot: SaveSlotData;
  settings: GlobalSettings;
  weaponSpecs: Record<WeaponId, WeaponSpec>;
  levelSeed: string;
  levelSize: LevelSize;
  challenge: MissionChallengeConfig;
  webglLost: boolean;
  runSummary: RunSummaryWithRecord | null;
  onLevelSizeChange: (size: LevelSize) => void;
  onLevelSeedChange: (seed: string) => void;
  onRandomizeSeed: () => void;
  onChallengeChange: (next: MissionChallengeConfig) => void;
  onStart: () => void;
  onNewRandomLevelStart: () => void;
  onOpenDesigner: () => void;
  onSwitchSave: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onSensitivityChange: (value: number) => void;
  onToggleMute: () => void;
}

type HubSectionId = 'mission' | 'difficulty' | 'arsenal' | 'controls' | 'settings';
type PauseSectionId = 'settings' | 'controls';

const SIZE_OPTIONS: Array<{
  id: LevelSize;
  label: string;
  sectors: number;
  desc: string;
}> = [
  {
    id: 'short',
    label: 'Kurz',
    sectors: 4,
    desc: 'Kompakter Einsatz mit schnellem Boss-Finale.',
  },
  {
    id: 'medium',
    label: 'Mittel',
    sectors: 5,
    desc: 'Ausgewogene Werkstatt-Tour mit Abzweigungen.',
  },
  {
    id: 'long',
    label: 'Lang',
    sectors: 7,
    desc: 'Großer Bauplan mit mehr Nebenräumen und hohem Abschluss-Bonus.',
  },
];

const CONTROL_BINDINGS: Array<{ keys: string; action: string }> = [
  { keys: 'W A S D', action: 'Bewegen (in Deckung: seitlich verschieben)' },
  { keys: 'F', action: 'Anvisierte Deckung einnehmen / wechseln / verlassen' },
  { keys: 'Linksklick', action: 'Schießen (späht automatisch aus Deckung)' },
  { keys: 'Rechtsklick', action: 'Zielen / Visier (späht aus Deckung)' },
  { keys: 'Q / E', action: 'Seitlich lehnen / Deckungsseite wählen' },
  { keys: 'C', action: 'Ducken (leiser & präziser)' },
  { keys: 'Shift', action: 'Sprinten (lauter für Gegner)' },
  { keys: 'Space', action: 'Springen (verlässt Deckung)' },
  { keys: '1 – 3', action: 'Waffe wechseln' },
  { keys: 'R', action: 'Nachladen' },
  { keys: 'Esc', action: 'Pause-Menü öffnen' },
];

function sizeLabel(size: LevelSize): string {
  return size === 'short' ? 'Kurz' : size === 'long' ? 'Lang' : 'Mittel';
}

function formatTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const MenuOverlays: React.FC<MenuOverlaysProps> = ({
  phase,
  saveSlot,
  settings,
  weaponSpecs,
  levelSeed,
  levelSize,
  challenge,
  webglLost,
  runSummary,
  onLevelSizeChange,
  onLevelSeedChange,
  onRandomizeSeed,
  onChallengeChange,
  onStart,
  onNewRandomLevelStart,
  onOpenDesigner,
  onSwitchSave,
  onResume,
  onRestart,
  onMainMenu,
  onSensitivityChange,
  onToggleMute,
}) => {
  const [activeSection, setActiveSection] = useState<HubSectionId>('mission');
  const [pauseSection, setPauseSection] = useState<PauseSectionId>('settings');

  const stats = saveSlot.stats;
  const upgradeProgress = countUnlockedUpgrades(saveSlot);
  const challengeProfile = computeChallengeProfile(challenge);
  const currentSizeOpt =
    SIZE_OPTIONS.find((opt) => opt.id === levelSize) ?? SIZE_OPTIONS[1];

  const handleSelectTier = (tier: DifficultyTierId) => {
    onChallengeChange({ ...challenge, tier });
  };

  const handleToggleModifier = (modId: RiskModifierId) => {
    const exists = challenge.modifiers.includes(modId);
    const nextMods = exists
      ? challenge.modifiers.filter((m) => m !== modId)
      : [...challenge.modifiers, modId];
    onChallengeChange({ ...challenge, modifiers: nextMods });
  };

  if (webglLost) {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-6"
        style={{ backgroundColor: 'rgba(26, 20, 15, 0.86)' }}
      >
        <div className="relative w-full max-w-md diy-paper rounded-xs p-8">
          <TapeStrip className="absolute -top-3 left-1/2 -translate-x-1/2 w-28 h-6" rotate={-2} />
          <RubberStamp label="HINWEIS" tone="red" rotate={-4} size="sm" />
          <h2 className="font-display text-3xl font-bold text-[#231A13] mt-3">
            3D-Ansicht unterbrochen
          </h2>
          <p className="mt-2 text-sm text-[#4A3B2F] leading-relaxed">
            Der WebGL-Kontext wurde vom Browser zurückgesetzt. Lade die Seite neu, um weiterzuspielen.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 px-5 py-2.5 diy-btn-primary font-display text-lg font-bold rounded-xs cursor-pointer"
          >
            Neu laden
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'playing') return null;

  const isEndScreen = (phase === 'gameover' || phase === 'victory') && runSummary !== null;

  const hubNavItems: Array<{
    id: HubSectionId;
    label: string;
    meta?: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'mission',
      label: 'Einsatz & Bauplan',
      meta: sizeLabel(levelSize),
      icon: <Compass className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'difficulty',
      label: 'Schwierigkeit',
      meta: formatMultiplier(challengeProfile.currencyMultiplier),
      icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'arsenal',
      label: 'Ausrüstung',
      meta: `${saveSlot.unlockedSlots.length}/3`,
      icon: <Crosshair className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'controls',
      label: 'Steuerung',
      icon: <Keyboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'settings',
      label: 'Einstellungen',
      icon: <SlidersHorizontal className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      style={{
        backgroundColor:
          phase === 'menu' ? 'rgba(24, 18, 13, 0.44)' : 'rgba(24, 18, 13, 0.7)',
      }}
    >
      {/* ==================== MAIN MENU: LEFT CARDBOARD RAIL + RIGHT PAPER SHEET ==================== */}
      {phase === 'menu' && (
        <div className="relative my-auto w-full max-w-5xl grid grid-cols-1 md:grid-cols-[276px_1fr] gap-4 sm:gap-5 items-stretch">
          {/* LEFT RAIL: Brand, Primary Start CTA & Navigation List */}
          <aside className="relative diy-cardboard rounded-xs p-5 flex flex-col justify-between gap-5">
            <TapeStrip
              className="absolute -top-3 left-7 w-24 h-6"
              rotate={-5}
              tone="cream"
            />

            <div>
              {/* Brand Header */}
              <div className="pb-4 border-b border-dashed border-[#4A3521]/45">
                <h1 className="font-display text-5xl font-bold tracking-tight text-[#1F160F] leading-none">
                  KartonKampf
                </h1>
                <HandUnderline className="w-44 h-2.5 mt-0.5" color="#B82924" />
                <div className="mt-2.5 flex items-center gap-2 text-xs font-bold text-[#4A3521]">
                  <span>Spielstand {saveSlot.slotId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-nums text-[#7C4305] inline-flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-[#8A4D06]" />
                    {saveSlot.currency.toLocaleString('de-DE')}
                  </span>
                </div>
              </div>

              {/* Primary CTA: Always 1 click away */}
              <div className="pt-4">
                <button
                  type="button"
                  onClick={onStart}
                  className="diy-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-3 font-display text-2xl font-bold leading-none rounded-xs cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B82924]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>Mission starten</span>
                </button>
              </div>

              {/* Left Menu Button List */}
              <nav aria-label="Hauptmenü" className="mt-4 space-y-1.5">
                {hubNavItems.map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xs text-left cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B82924] ${
                        active
                          ? 'bg-[#F7F0E2] text-[#1F160F] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                          : 'bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE] hover:border-[#5E4A39]/55'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <span className={active ? 'text-[#B82924]' : 'text-[#5C442E]'}>
                          {item.icon}
                        </span>
                        <span className="text-sm font-bold truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {item.meta && (
                          <span className="font-mono-nums text-[11px] font-bold text-[#5A442C]">
                            {item.meta}
                          </span>
                        )}
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition-transform ${
                            active ? 'text-[#231A13] translate-x-0.5' : 'text-[#7A6147]/70'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom Utility Actions */}
            <div className="pt-4 border-t border-dashed border-[#4A3521]/45 space-y-2">
              <button
                type="button"
                onClick={onOpenDesigner}
                className="diy-btn-secondary w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-bold rounded-xs cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B82924]"
              >
                <Wrench className="w-4 h-4 text-[#4A3726] shrink-0" />
                <span>Waffen-Werkbank</span>
              </button>

              <button
                type="button"
                onClick={onSwitchSave}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#3E2D1E] hover:text-[#1F160F] hover:underline cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Spielstand wechseln</span>
              </button>
            </div>
          </aside>

          {/* RIGHT DETAIL PANE: Contextual Ruled-Paper Sheet */}
          <section className="relative diy-ruled-paper rounded-xs px-6 sm:px-8 py-6 sm:py-7 md:min-h-[548px] md:max-h-[86vh] overflow-y-auto diy-scroll flex flex-col justify-between">
            <TapeStrip
              className="absolute -top-3.5 right-10 w-28 h-7"
              rotate={5}
              tone="yellow"
            />
            <CoffeeStain
              className="absolute -bottom-4 right-5"
              size={128}
              rotate={16}
              opacity={0.16}
            />
            <InkSmudge className="absolute bottom-12 left-5" opacity={0.08} />

            {/* ==================== TAB 1: EINSATZ & BAUPLAN ==================== */}
            {activeSection === 'mission' && (
              <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-6 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-dashed border-[#5E4A39]/45">
                  <div>
                    <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                      Einsatz &amp; Bauplan
                    </h2>
                    <HandUnderline className="w-44 h-2.5 mt-1" color="#B82924" />
                    <p className="mt-2 text-sm text-[#4A3B2F] max-w-lg leading-relaxed">
                      Wähle Umfang und Bauplan für deinen nächsten Lauf durch die verzweigten
                      Karton-Sektoren.
                    </p>
                  </div>

                  {/* Current Run Snapshot Sticky */}
                  <div
                    className="relative diy-sticky px-4 py-2.5 rounded-xs min-w-[176px]"
                    style={{ transform: 'rotate(1.2deg)' }}
                  >
                    <Paperclip className="absolute -top-4 left-3" rotate={-10} />
                    <p className="text-[11px] font-bold text-[#664C23]">Aktiver Einsatz</p>
                    <p className="font-display text-2xl font-bold text-[#231A13] leading-tight mt-0.5">
                      {challengeProfile.tierSpec.label}
                    </p>
                    <p className="text-xs font-mono-nums font-bold text-[#286B53] mt-0.5">
                      {formatMultiplier(challengeProfile.currencyMultiplier)} Papp-Taler
                      {challenge.modifiers.length > 0
                        ? ` · ${challenge.modifiers.length} Mod.`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* Level Size Selector */}
                <div>
                  <h3 className="font-display text-2xl font-bold text-[#231A13] mb-2.5">
                    Level-Größe
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {SIZE_OPTIONS.map((opt) => {
                      const active = levelSize === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onLevelSizeChange(opt.id)}
                          aria-pressed={active}
                          className={`p-3.5 rounded-xs text-left cursor-pointer transition-colors ${
                            active ? 'diy-card-active' : 'diy-card'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-display text-2xl font-bold text-[#231A13] leading-none">
                              {opt.label}
                            </span>
                            <span className="font-mono-nums text-xs font-bold text-[#5E4A39]">
                              {opt.sectors} Sektoren
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-[#4A3B2F] leading-snug">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Procedural Seed Row */}
                <div className="pt-4 border-t border-dashed border-[#5E4A39]/40">
                  <h3 className="font-display text-2xl font-bold text-[#231A13] mb-2">
                    Bauplan-Seed
                  </h3>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={levelSeed}
                      maxLength={14}
                      onChange={(e) => onLevelSeedChange(e.target.value.toUpperCase())}
                      className="font-mono-nums text-sm font-bold uppercase w-40 px-3 py-2 bg-[#FBF7EE] text-[#231A13] border-[1.5px] border-[#5E4A39] rounded-xs focus:outline-none focus:border-[#B82924]"
                      aria-label="Level-Bauplan Seed"
                    />
                    <button
                      type="button"
                      onClick={onRandomizeSeed}
                      className="diy-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="w-4 h-4 text-[#8C201B]" />
                      <span>Neuen Bauplan würfeln</span>
                    </button>
                    <span className="text-xs text-[#5E4A39]">
                      Gleicher Seed = identische Raumaufteilung ({currentSizeOpt.sectors} Sektoren)
                    </span>
                  </div>
                </div>

                {/* Quiet Footer Summary Bar */}
                <div className="mt-auto pt-4 border-t border-dashed border-[#5E4A39]/40 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-[#5A4736]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      Rekord:{' '}
                      <strong className="font-mono-nums text-[#231A13]">
                        {stats.bestScore > 0 ? stats.bestScore.toLocaleString('de-DE') : '—'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Bestzeit:{' '}
                      <strong className="font-mono-nums text-[#231A13]">
                        {stats.bestTimeSec !== null ? formatTime(stats.bestTimeSec) : '—'}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Siege:{' '}
                      <strong className="font-mono-nums text-[#231A13]">{stats.victories}</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('difficulty')}
                    className="text-xs font-bold text-[#9A2722] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Gefahrenstufe &amp; Risiko anpassen →
                  </button>
                </div>
              </div>
            )}

            {/* ==================== TAB 2: SCHWIERIGKEIT & RISIKO ==================== */}
            {activeSection === 'difficulty' && (
              <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-5 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-dashed border-[#5E4A39]/45">
                  <div>
                    <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                      Schwierigkeit &amp; Risiko
                    </h2>
                    <HandUnderline className="w-52 h-2.5 mt-1" color="#B82924" />
                    <p className="mt-2 text-sm text-[#4A3B2F] leading-relaxed">
                      Höhere Gefahrenstufen und Risiko-Modifikatoren erhöhen deine Papp-Taler-Ausbeute.
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-[#5A4736]">Gesamt-Bonus</p>
                    <p
                      className={`font-mono-nums text-3xl font-bold leading-tight ${
                        challengeProfile.currencyMultiplier > 1
                          ? 'text-[#286B53]'
                          : 'text-[#231A13]'
                      }`}
                    >
                      {formatMultiplier(challengeProfile.currencyMultiplier)}
                    </p>
                  </div>
                </div>

                {/* 4 Difficulty Tiers (2x2 Grid) */}
                <div>
                  <h3 className="font-display text-2xl font-bold text-[#231A13] mb-2.5">
                    Gefahrenstufe
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DIFFICULTY_TIERS.map((tier) => {
                      const active = challenge.tier === tier.id;
                      const isNightmare = tier.id === 'nightmare';
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => handleSelectTier(tier.id)}
                          aria-pressed={active}
                          className={`p-3 rounded-xs text-left cursor-pointer transition-colors ${
                            active
                              ? isNightmare
                                ? 'bg-[#B82924] text-[#FBF7EE] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                                : 'diy-card-active'
                              : 'diy-card'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`font-display text-2xl font-bold leading-none ${
                                active && isNightmare ? 'text-[#FBF7EE]' : 'text-[#231A13]'
                              }`}
                            >
                              {tier.label}
                            </span>
                            <span
                              className={`font-mono-nums text-xs font-bold ${
                                active && isNightmare ? 'text-[#F5E6A8]' : 'text-[#286B53]'
                              }`}
                            >
                              {formatMultiplier(tier.currencyMultiplier)}
                            </span>
                          </div>
                          <p
                            className={`mt-1.5 text-xs leading-snug ${
                              active && isNightmare ? 'text-[#F6EAE2]' : 'text-[#4A3B2F]'
                            }`}
                          >
                            {tier.shortDesc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5 Risk Modifiers */}
                <div className="pt-3 border-t border-dashed border-[#5E4A39]/40">
                  <div className="flex items-baseline justify-between gap-2 mb-2.5">
                    <h3 className="font-display text-2xl font-bold text-[#231A13]">
                      Risiko-Modifikatoren
                    </h3>
                    <span className="font-mono-nums text-xs font-bold text-[#5E4A39]">
                      {challenge.modifiers.length} / {RISK_MODIFIERS.length} aktiv
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {RISK_MODIFIERS.map((mod) => {
                      const active = challenge.modifiers.includes(mod.id);
                      const bonusPct = Math.round(mod.currencyBonus * 100);
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => handleToggleModifier(mod.id)}
                          aria-pressed={active}
                          className={`flex items-start gap-2.5 p-3 rounded-xs text-left cursor-pointer transition-colors ${
                            active ? 'diy-card-active' : 'diy-card'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-[#286B53] border-[#1B4A39] text-[#FBF7EE]'
                                : 'bg-[#FBF7EE] border-[#7E6852]'
                            }`}
                          >
                            {active && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-bold text-[#231A13] truncate">
                                {mod.label}
                              </span>
                              <span className="font-mono-nums text-xs font-bold text-[#286B53] whitespace-nowrap shrink-0">
                                +{bonusPct}%
                              </span>
                            </span>
                            <span className="block text-xs text-[#564434] leading-snug mt-0.5">
                              {mod.shortDesc}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 3: AUSRÜSTUNG / ARSENAL ==================== */}
            {activeSection === 'arsenal' && (
              <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-5 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-dashed border-[#5E4A39]/45">
                  <div>
                    <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                      Deine Ausrüstung
                    </h2>
                    <HandUnderline className="w-44 h-2.5 mt-1" color="#B82924" />
                    <p className="mt-2 text-sm text-[#4A3B2F] leading-relaxed">
                      Deine 3 Waffenslots für den Einsatz. Bauteile, Skins und neue Slots schaltest
                      du in der 3D-Werkbank frei.
                    </p>
                  </div>

                  <div className="text-right shrink-0 text-xs font-bold text-[#5A4736]">
                    <p className="font-mono-nums text-lg font-bold text-[#8A4D06]">
                      {saveSlot.currency.toLocaleString('de-DE')} Taler
                    </p>
                    <p className="font-mono-nums mt-0.5">
                      {upgradeProgress.unlocked}/{upgradeProgress.total} Upgrades
                    </p>
                  </div>
                </div>

                {/* 3 Spacious Weapon Slots */}
                <div className="space-y-3">
                  {WEAPON_ORDER.map((id) => {
                    const w = weaponSpecs[id];
                    const unlocked = saveSlot.unlockedSlots.includes(id);
                    const slotPrice = getSlotPrice(id);

                    if (!unlocked) {
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={onOpenDesigner}
                          className="w-full flex items-center justify-between gap-4 p-4 rounded-xs border border-dashed border-[#7E6852] bg-[#EFE6D3]/70 hover:bg-[#EAE0C8] text-left cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="font-mono-nums text-sm font-bold w-9 h-9 flex items-center justify-center rounded-xs bg-[#D8CBB1] text-[#5C4B3B] border border-[#7E6852] shrink-0">
                              <Lock className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-display text-2xl font-bold text-[#4A3B2D] leading-none">
                                Waffenslot {w.slot} gesperrt
                              </p>
                              <p className="text-xs text-[#6B5744] mt-1">
                                In der Waffen-Werkbank freischaltbar
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-nums text-sm font-bold text-[#8A4D06] whitespace-nowrap shrink-0">
                            {slotPrice.toLocaleString('de-DE')} Taler
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={id}
                        className="diy-paper p-4 rounded-xs flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <span className="diy-cardboard font-mono-nums text-sm font-bold w-9 h-9 flex items-center justify-center rounded-xs shrink-0">
                            {w.slot}
                          </span>
                          <div className="min-w-0">
                            <p className="font-display text-2xl font-bold text-[#231A13] leading-none">
                              {w.name}
                            </p>
                            <p className="text-xs text-[#5D4B3B] mt-1">{w.description}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-mono-nums font-bold text-[#3E3024]">
                              <span>
                                Schaden {w.pellets > 1 ? `${w.damage}×${w.pellets}` : w.damage}
                              </span>
                              <span aria-hidden="true" className="text-[#8A7560]">
                                ·
                              </span>
                              <span>Magazin {w.magSize}</span>
                              <span aria-hidden="true" className="text-[#8A7560]">
                                ·
                              </span>
                              <span>
                                Reichweite {Math.round(w.range)}–{Math.round(w.maxRange)} m
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-auto pt-4 border-t border-dashed border-[#5E4A39]/40 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#5A4736]">
                    Läufe, Visiere, Magazine &amp; Karton-Finishes lassen sich frei kombinieren.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenDesigner}
                    className="diy-btn-primary inline-flex items-center gap-2 px-5 py-2.5 font-display text-xl font-bold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    <Wrench className="w-4 h-4" />
                    <span>3D Waffen-Werkbank öffnen</span>
                  </button>
                </div>
              </div>
            )}

            {/* ==================== TAB 4: STEUERUNG & TAKTIK ==================== */}
            {activeSection === 'controls' && (
              <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-5 flex-1">
                <div className="pb-4 border-b border-dashed border-[#5E4A39]/45">
                  <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                    Steuerung &amp; Taktik
                  </h2>
                  <HandUnderline className="w-48 h-2.5 mt-1" color="#B82924" />
                  <p className="mt-2 text-sm text-[#4A3B2F] leading-relaxed">
                    Alle Tasten für Bewegung, Zielen und Kampf in der Karton-Werkstatt.
                  </p>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
                  {CONTROL_BINDINGS.map((row) => (
                    <div
                      key={row.keys}
                      className="flex items-baseline justify-between gap-4 pb-2 border-b border-dashed border-[#5E4A39]/25"
                    >
                      <dt className="font-mono-nums text-xs font-bold text-[#9A2722] whitespace-nowrap">
                        {row.keys}
                      </dt>
                      <dd className="text-[#2E2319] text-right">{row.action}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-auto pt-4 border-t border-dashed border-[#5E4A39]/40">
                  <h3 className="font-display text-2xl font-bold text-[#231A13] mb-2">
                    Werkstatt-Tipps
                  </h3>
                  <ul className="space-y-1.5 text-sm text-[#3E3024] leading-relaxed">
                    <li>
                      <strong className="text-[#286B53]">Schleichen &amp; Verdacht:</strong>{' '}
                      Geduckt erkennen dich Gegner deutlich langsamer — achte auf das{' '}
                      <span className="font-mono-nums font-bold">?</span>-Symbol über ihren Köpfen.
                    </li>
                    <li>
                      <strong className="text-[#286B53]">Deckung nutzen:</strong> Karton-Kisten
                      schützen vor Treffern, zerbrechen aber nach starkem Beschuss.
                    </li>
                    <li>
                      <strong className="text-[#286B53]">Nebenräume:</strong> Abzweigungen bergen
                      zusätzliche Medkits, Munition und Bonus-Papp-Taler.
                    </li>
                  </ul>
                </div>
              </div>
            )}

            {/* ==================== TAB 5: EINSTELLUNGEN ==================== */}
            {activeSection === 'settings' && (
              <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-6 flex-1">
                <div className="pb-4 border-b border-dashed border-[#5E4A39]/45">
                  <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                    Einstellungen
                  </h2>
                  <HandUnderline className="w-36 h-2.5 mt-1" color="#B82924" />
                  <p className="mt-2 text-sm text-[#4A3B2F] leading-relaxed">
                    Passe Steuerung und Ton nach deinem Geschmack an — Änderungen werden sofort
                    gespeichert.
                  </p>
                </div>

                <div className="space-y-5 max-w-xl">
                  {/* Mouse Sensitivity */}
                  <div className="pb-5 border-b border-dashed border-[#5E4A39]/35">
                    <div className="flex items-baseline justify-between gap-4">
                      <label
                        htmlFor="hub-sensitivity-slider"
                        className="text-base font-bold text-[#231A13]"
                      >
                        Mausempfindlichkeit
                      </label>
                      <span className="font-mono-nums text-base font-bold text-[#9A2722]">
                        {settings.sensitivity.toFixed(1)}×
                      </span>
                    </div>
                    <p className="text-xs text-[#5A4736] mt-0.5">
                      Drehgeschwindigkeit der Kamera beim Umschauen und Zielen.
                    </p>
                    <input
                      id="hub-sensitivity-slider"
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.1}
                      value={settings.sensitivity}
                      onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
                      className="craft-slider w-full mt-3"
                    />
                  </div>

                  {/* Sound & Music Toggle */}
                  <div className="pb-5 border-b border-dashed border-[#5E4A39]/35 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-base font-bold text-[#231A13]">Ton &amp; Musik</p>
                      <p className="text-xs text-[#5A4736] mt-0.5">
                        Schaltet Level-Soundtrack und alle Karton-Soundeffekte um.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleMute}
                      className="diy-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-xs cursor-pointer whitespace-nowrap"
                    >
                      {settings.muted ? (
                        <VolumeX className="w-4 h-4 text-[#B82924]" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#286B53]" />
                      )}
                      <span>{settings.muted ? 'Ausgeschaltet' : 'Eingeschaltet'}</span>
                    </button>
                  </div>

                  {/* Active Save Info */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-base font-bold text-[#231A13]">
                        Aktiver Spielstand {saveSlot.slotId}
                      </p>
                      <p className="text-xs text-[#5A4736] mt-0.5 font-mono-nums">
                        {saveSlot.currency.toLocaleString('de-DE')} Papp-Taler ·{' '}
                        {upgradeProgress.unlocked}/{upgradeProgress.total} Upgrades ·{' '}
                        {stats.victories} Siege
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onSwitchSave}
                      className="diy-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-xs cursor-pointer whitespace-nowrap"
                    >
                      <BookOpen className="w-4 h-4 text-[#4A3726]" />
                      <span>Spielstand wechseln</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== PAUSE MENU: LEFT ACTIONS + RIGHT DETAILS ==================== */}
      {phase === 'paused' && (
        <div className="relative w-full max-w-2xl grid grid-cols-1 sm:grid-cols-[230px_1fr] gap-4 items-stretch">
          {/* Left Cardboard Action List */}
          <aside className="relative diy-cardboard rounded-xs p-5 flex flex-col justify-between gap-4">
            <TapeStrip
              className="absolute -top-3 left-6 w-24 h-6"
              rotate={-4}
              tone="yellow"
            />

            <div>
              <div className="pb-3 border-b border-dashed border-[#4A3521]/45 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-4xl font-bold text-[#1F160F] leading-none">
                    Pause
                  </h2>
                  <HandUnderline className="w-24 h-2 mt-0.5" color="#B82924" />
                </div>
                <RubberStamp label="STOPP" tone="red" rotate={6} size="sm" />
              </div>

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={onResume}
                  className="diy-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 font-display font-bold text-xl leading-none rounded-xs cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Fortsetzen</span>
                </button>

                <div className="pt-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setPauseSection('settings')}
                    aria-current={pauseSection === 'settings' ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xs text-sm font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      pauseSection === 'settings'
                        ? 'bg-[#F7F0E2] text-[#1F160F] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                        : 'bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>Einstellungen</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPauseSection('controls')}
                    aria-current={pauseSection === 'controls' ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xs text-sm font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      pauseSection === 'controls'
                        ? 'bg-[#F7F0E2] text-[#1F160F] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                        : 'bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Keyboard className="w-4 h-4" />
                      <span>Steuerung</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-dashed border-[#4A3521]/45 space-y-2">
              <button
                type="button"
                onClick={onRestart}
                className="diy-btn-secondary w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Level neustarten</span>
              </button>
              <button
                type="button"
                onClick={onMainMenu}
                className="diy-btn-secondary w-full px-3.5 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
              >
                Zurück zum Hauptmenü
              </button>
            </div>
          </aside>

          {/* Right Paper Detail Sheet */}
          <section className="relative diy-paper rounded-xs p-6 flex flex-col justify-between min-h-[340px]">
            <CoffeeStain
              className="absolute -bottom-4 -right-4"
              size={108}
              rotate={-22}
              opacity={0.16}
            />

            {pauseSection === 'settings' ? (
              <div className="relative z-10 space-y-5">
                <div className="pb-3 border-b border-dashed border-[#5E4A39]/45">
                  <h3 className="font-display text-3xl font-bold text-[#231A13] leading-none">
                    Einstellungen
                  </h3>
                  <p className="mt-1.5 text-xs text-[#4A3B2F]">
                    Klicke links auf Fortsetzen, um die Maus-Steuerung im Level wieder zu aktivieren.
                  </p>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-4">
                    <label
                      htmlFor="pause-sensitivity-slider"
                      className="text-sm font-bold text-[#2E2319]"
                    >
                      Mausempfindlichkeit
                    </label>
                    <span className="font-mono-nums text-sm font-bold text-[#9A2722]">
                      {settings.sensitivity.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    id="pause-sensitivity-slider"
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.1}
                    value={settings.sensitivity}
                    onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
                    className="craft-slider w-full mt-2.5"
                  />
                </div>

                <div className="pt-4 border-t border-dashed border-[#5E4A39]/35 flex items-center justify-between gap-4">
                  <span className="text-sm font-bold text-[#2E2319]">Ton &amp; Musik</span>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="diy-btn-secondary inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    {settings.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#B82924]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#286B53]" />
                    )}
                    <span>{settings.muted ? 'Ausgeschaltet' : 'Eingeschaltet'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative z-10">
                <div className="pb-3 border-b border-dashed border-[#5E4A39]/45 mb-3">
                  <h3 className="font-display text-3xl font-bold text-[#231A13] leading-none">
                    Steuerung
                  </h3>
                </div>
                <dl className="space-y-2 text-xs">
                  {CONTROL_BINDINGS.map((row) => (
                    <div
                      key={row.keys}
                      className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-dashed border-[#5E4A39]/25"
                    >
                      <dt className="font-mono-nums font-bold text-[#9A2722] whitespace-nowrap">
                        {row.keys}
                      </dt>
                      <dd className="text-[#2E2319] text-right">{row.action}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== MISSION REPORT: VICTORY OR GAME OVER ==================== */}
      {isEndScreen && runSummary && (
        <div className="relative w-full max-w-xl diy-ruled-paper rounded-xs px-7 sm:px-9 py-7">
          <TapeStrip className="absolute -top-3.5 left-9 w-28 h-7" rotate={-4} tone="cream" />
          <TapeStrip className="absolute -top-3.5 right-10 w-24 h-7" rotate={6} tone="kraft" />
          <CoffeeStain className="absolute bottom-2 right-5" size={120} rotate={-14} opacity={0.2} />

          {/* Report Heading + Bold Rubber Stamp */}
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-dashed border-[#5E4A39]/45 pl-4">
            <div>
              <p className="text-xs font-bold text-[#64503E]">
                {runSummary.victory
                  ? `Einsatzbericht · Alle ${runSummary.totalSectors} Sektoren gesichert`
                  : `Einsatzbericht · Gefallen in Sektor ${runSummary.sector} von ${runSummary.totalSectors}`}
              </p>
              <h2 className="font-display text-4xl sm:text-5xl font-bold text-[#231A13] leading-none mt-1">
                {runSummary.victory ? 'Werkstatt gesichert!' : 'Karton zerknittert'}
              </h2>
              <HandUnderline
                className="w-48 h-2.5 mt-1"
                color={runSummary.victory ? '#286B53' : '#B82924'}
              />
            </div>

            <div className="flex flex-col items-end gap-2 pt-1">
              <RubberStamp
                label={runSummary.victory ? 'MISSION ERFÜLLT' : 'GESCHEITERT'}
                tone={runSummary.victory ? 'green' : 'red'}
                rotate={-5}
                size="md"
              />
              {runSummary.isNewRecord && (
                <RubberStamp label="NEUER REKORD!" tone="amber" rotate={4} size="sm" />
              )}
            </div>
          </div>

          {/* 4-Column Tabular Metrics */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-dashed border-[#5E4A39]/45 pl-4">
            <div>
              <p className="text-xs font-bold text-[#64503E]">Punkte</p>
              <p className="font-mono-nums text-2xl font-bold text-[#9A5B0A] mt-0.5">
                {runSummary.score.toLocaleString('de-DE')}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#64503E]">Zeit</p>
              <p className="font-mono-nums text-2xl font-bold text-[#231A13] mt-0.5">
                {formatTime(runSummary.elapsedTime)}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#64503E]">Besiegt</p>
              <p className="font-mono-nums text-2xl font-bold text-[#231A13] mt-0.5">
                {runSummary.kills}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-[#64503E]">Trefferquote</p>
              <p className="font-mono-nums text-2xl font-bold text-[#231A13] mt-0.5">
                {runSummary.accuracy}%
              </p>
            </div>
          </div>

          {/* Papp-Taler Quittung (Run Earnings Receipt — always kept even on defeat) */}
          <div className="relative z-10 my-4 ml-4 diy-sticky px-4 py-3 rounded-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-dashed border-[#6E5634]/45">
              <div>
                <span className="font-display text-xl font-bold text-[#231A13] inline-flex items-center gap-1.5 leading-none">
                  <Coins className="w-4 h-4 text-[#9A5B0A]" />
                  <span>Papp-Taler Quittung</span>
                </span>
                <p className="text-[11px] font-bold text-[#5C492E] mt-0.5">
                  {getDifficultyTierSpec(runSummary.challenge.tier).label}
                  {' · '}
                  {runSummary.challenge.modifiers.length === 0
                    ? 'Keine Modifikatoren'
                    : `${runSummary.challenge.modifiers.length} Risiko-Mod.`}
                  {' · '}
                  <span className="font-mono-nums text-[#231A13]">
                    {formatMultiplier(runSummary.currencyMultiplier)}
                  </span>
                </p>
              </div>
              <span className="font-mono-nums text-sm font-bold text-[#286B53]">
                +{runSummary.earnings.total.toLocaleString('de-DE')} Papp-Taler gutgeschrieben
              </span>
            </div>
            <div
              className={`mt-2 grid grid-cols-2 gap-2 text-xs ${
                runSummary.earnings.challengeBonus > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
              }`}
            >
              <div>
                <span className="text-[#5C492E] block">Gegner-Drops</span>
                <strong className="font-mono-nums text-[#231A13]">
                  +{runSummary.earnings.drops}
                </strong>
              </div>
              <div>
                <span className="text-[#5C492E] block">Sektor &amp; Nebenraum</span>
                <strong className="font-mono-nums text-[#231A13]">
                  +{runSummary.earnings.sectorBonuses + runSummary.earnings.sideRoomBonuses}
                </strong>
              </div>
              <div>
                <span className="text-[#5C492E] block">Kopftreffer</span>
                <strong className="font-mono-nums text-[#231A13]">
                  +{runSummary.earnings.headshotBonuses}
                </strong>
              </div>
              <div>
                <span className="text-[#5C492E] block">Abschluss-Bonus</span>
                <strong className="font-mono-nums text-[#231A13]">
                  +{runSummary.earnings.completionBonus}
                </strong>
              </div>
              {runSummary.earnings.challengeBonus > 0 && (
                <div>
                  <span className="text-[#5C492E] block">Gefahren-Bonus</span>
                  <strong className="font-mono-nums text-[#286B53]">
                    +{runSummary.earnings.challengeBonus}
                  </strong>
                </div>
              )}
            </div>
            <div className="mt-2 pt-1.5 border-t border-dashed border-[#6E5634]/40 flex items-center justify-between text-xs font-bold text-[#4A3820]">
              <span>Neuer Kontostand (Spielstand {saveSlot.slotId})</span>
              <span className="font-mono-nums text-sm text-[#8A4D06]">
                {runSummary.newBalance.toLocaleString('de-DE')} Papp-Taler
              </span>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#4A3A2C] pb-4 pl-4">
            <span>
              Bauplan:{' '}
              <strong className="font-mono-nums text-[#231A13]">{runSummary.seed}</strong>{' '}
              <span className="text-[#6B5642]">({sizeLabel(runSummary.size)})</span>
            </span>
            <span>
              Kopftreffer:{' '}
              <strong className="font-mono-nums text-[#231A13]">{runSummary.headshots}</strong>
            </span>
            <span>
              Bestleistung:{' '}
              <strong className="font-mono-nums text-[#9A5B0A]">
                {stats.bestScore.toLocaleString('de-DE')}
              </strong>
              {stats.bestTimeSec !== null && (
                <span className="ml-1.5 font-mono-nums text-[#5A4837]">
                  ({formatTime(stats.bestTimeSec)})
                </span>
              )}
            </span>
          </div>

          <div className="relative z-10 mt-1 pl-4 flex flex-wrap gap-2.5">
            {runSummary.victory ? (
              <>
                <button
                  type="button"
                  onClick={onNewRandomLevelStart}
                  className="diy-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 font-display font-bold text-xl rounded-xs cursor-pointer whitespace-nowrap"
                >
                  <Dices className="w-4 h-4" />
                  <span>Neues Level</span>
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="diy-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-base font-display font-bold rounded-xs cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Nochmal</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onRestart}
                  className="diy-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 font-display font-bold text-xl rounded-xs cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Nochmal versuchen</span>
                </button>
                <button
                  type="button"
                  onClick={onNewRandomLevelStart}
                  className="diy-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-base font-display font-bold rounded-xs cursor-pointer whitespace-nowrap"
                >
                  <Dices className="w-4 h-4" />
                  <span>Neues Level</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onOpenDesigner}
              className="diy-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-base font-display font-bold rounded-xs cursor-pointer whitespace-nowrap"
            >
              <Wrench className="w-4 h-4" />
              <span>Werkbank</span>
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="diy-btn-secondary px-4 py-2.5 text-base font-display font-bold rounded-xs cursor-pointer whitespace-nowrap"
            >
              Menü
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
