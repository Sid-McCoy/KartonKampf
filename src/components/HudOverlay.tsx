import React from 'react';
import { Coins, Lock, Shield } from 'lucide-react';
import { formatMultiplier, getDifficultyTierSpec } from '../game/difficulty';
import { HudSnapshot, WEAPON_ORDER } from '../game/types';
import { CraftMiniMap } from './CraftMiniMap';
import { TapeStrip } from './CraftPaperUI';

interface HudOverlayProps {
  hud: HudSnapshot;
  bestScore: number;
  baseCurrency: number;
  onPause: () => void;
}

function formatTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  bestScore,
  baseCurrency,
  onPause,
}) => {
  if (hud.phase !== 'playing') return null;

  const activeSpec = hud.weaponSpecs[hud.activeWeapon];
  const activeAmmo = hud.ammo[hud.activeWeapon];
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const lowHp = hud.hp <= 30;
  const adsTighten = 1 - hud.adsAmount * 0.65;
  const crouchTighten = hud.isCrouching ? 0.8 : 1;
  const coverTighten = hud.inCover && hud.isCoverPeeking ? 0.78 : 1;
  const gapPx = Math.max(
    2,
    Math.round((5 + hud.crosshairSpread * 16) * adsTighten * crouchTighten * coverTighten)
  );
  const tickOpacity = Math.max(0.22, 1 - hud.adsAmount * 0.78);
  const liveTotalCurrency = baseCurrency + hud.runCurrency;

  const hitColor =
    hud.hitMarker === 'kill'
      ? '#DC2626'
      : hud.hitMarker === 'head'
      ? '#EAB308'
      : '#F7F1E3';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Damage edge flash (compositor opacity only) */}
      <div
        className="absolute inset-0 transition-opacity duration-100"
        style={{
          opacity: hud.damageFlash * 0.62,
          boxShadow: 'inset 0 0 110px 28px rgba(184, 41, 36, 0.85)',
        }}
      />

      {/* ==================== TOP CORNERS: COMPACT CARDBOARD & PAPER TAGS ==================== */}
      <div className="absolute top-4 left-4 right-4 flex items-start justify-between gap-4">
        {/* Top-Left Column: Taped Kraft-Cardboard Sector Label + Hand-Drawn Paper Mini-Map */}
        <div className="flex flex-col items-start gap-2.5">
          <div className="relative diy-cardboard px-3.5 py-2 rounded-xs max-w-[304px]">
            <TapeStrip className="absolute -top-2.5 left-4 w-16 h-4" rotate={-5} tone="cream" />
            <div className="flex items-baseline justify-between gap-2.5">
              {hud.isSideRoom ? (
                <span className="font-display text-xl font-bold leading-none text-[#1E533F] whitespace-nowrap">
                  Nebenraum
                </span>
              ) : (
                <span className="font-display text-xl font-bold leading-none text-[#1E150E] whitespace-nowrap">
                  Sektor{' '}
                  <span className="font-mono-nums text-base text-[#8C201B]">
                    {hud.sectorIndex}/{hud.totalSectors}
                  </span>
                </span>
              )}
              <span className="text-xs font-bold text-[#3D2C1D] truncate">
                {hud.sectorName}
              </span>
            </div>

            {/* Dynamic Hand-Inked Sector Progress Strip */}
            <div className="mt-1.5 flex items-center gap-1">
              {Array.from({ length: hud.totalSectors }).map((_, idx) => {
                const num = idx + 1;
                const isPast = num < hud.sectorIndex;
                const isCurrent = num === hud.sectorIndex;
                return (
                  <div
                    key={num}
                    className="h-2 flex-1 border border-[#3C2B1B] rounded-[1px]"
                    style={{
                      backgroundColor: isPast
                        ? '#286B53'
                        : isCurrent
                        ? '#E6B84C'
                        : 'rgba(246, 239, 224, 0.52)',
                    }}
                  />
                );
              })}
            </div>

            <p className="mt-1 text-xs font-bold text-[#2A1E14] leading-tight truncate">
              {hud.objectiveText}
            </p>

            {hud.currencyMultiplier > 1 && (
              <p className="mt-1 pt-1 border-t border-dashed border-[#4A3521]/35 text-[11px] font-bold text-[#5A3F23] leading-tight truncate">
                {getDifficultyTierSpec(hud.difficultyTier).label}
                {' · '}
                <span className="font-mono-nums text-[#8C201B]">
                  {formatMultiplier(hud.currencyMultiplier)} Taler
                </span>
                {hud.activeModifiers.length > 0 && (
                  <span className="font-mono-nums text-[#4A3521]">
                    {' · '}
                    {hud.activeModifiers.length} Mod.
                  </span>
                )}
              </p>
            )}
          </div>

          <CraftMiniMap miniMap={hud.miniMap} seed={hud.levelSeed} />
        </div>

        {/* Top-Right: Compact Pinned Score + Papp-Taler Slip + Pause Tag */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-start gap-2.5">
            <div className="relative diy-paper px-3.5 py-2 rounded-xs text-right">
              <TapeStrip className="absolute -top-2.5 right-5 w-16 h-4" rotate={4} tone="yellow" />
              <div className="flex items-baseline justify-end gap-2.5 text-xs font-bold text-[#524132]">
                <span className="font-mono-nums">
                  {formatTime(hud.elapsedTime)}
                </span>
                <span className="text-[#8A7560]" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-baseline gap-1 text-[#9A5B0A]">
                  <Coins className="w-3.5 h-3.5 self-center text-[#B87410]" />
                  <strong className="font-mono-nums text-base text-[#8A4D06]">
                    {liveTotalCurrency.toLocaleString('de-DE')}
                  </strong>
                  {hud.runCurrency > 0 && (
                    <span className="font-mono-nums text-[11px] text-[#286B53]">
                      (+{hud.runCurrency})
                    </span>
                  )}
                </span>
                <span className="text-[#8A7560]" aria-hidden="true">
                  ·
                </span>
                <span>
                  Punkte{' '}
                  <strong className="font-mono-nums text-base text-[#1E150E] ml-0.5">
                    {hud.score.toLocaleString('de-DE')}
                  </strong>
                </span>
                <span className="text-[#8A7560] hidden md:inline" aria-hidden="true">
                  /
                </span>
                <span className="hidden md:inline text-[11px] text-[#6A5542]">
                  Rekord{' '}
                  <strong className="font-mono-nums text-[#9A5B0A]">
                    {Math.max(bestScore, hud.score).toLocaleString('de-DE')}
                  </strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onPause}
              className="pointer-events-auto diy-btn-secondary px-3 py-2 text-xs font-bold rounded-xs whitespace-nowrap shrink-0 cursor-pointer"
              title="Pause (Esc)"
            >
              Pause (Esc)
            </button>
          </div>

          {hud.currencyToast && (
            <div className="diy-sticky px-3 py-1 rounded-xs inline-flex items-center gap-1.5 text-xs font-bold text-[#231A13]">
              <Coins className="w-3.5 h-3.5 text-[#9A5B0A]" />
              <span>{hud.currencyToast}</span>
            </div>
          )}
        </div>
      </div>

      {/* ==================== BOSS STATUS STRIP (3-PHASE HP + PAKETBAND-PANZERUNG) ==================== */}
      {hud.boss && hud.boss.active && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 w-[300px] sm:w-[390px]">
          <div className="relative diy-paper px-4 py-2 rounded-xs border-[#3A2819]">
            <TapeStrip
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 h-4"
              rotate={-2}
              tone="kraft"
            />
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-display text-xl font-bold text-[#8C201B] leading-none whitespace-nowrap">
                  {hud.boss.name}
                </span>
                <span className="text-[#8A7560]" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-bold text-[#4A3726] truncate">
                  {hud.boss.phaseLabel}
                </span>
              </div>
              <span className="font-mono-nums text-xs font-bold text-[#231A13] whitespace-nowrap shrink-0">
                {hud.boss.hp}
                <span className="text-[#6B5846]">/{hud.boss.maxHp}</span>
              </span>
            </div>

            {hud.boss.maxArmor > 0 && hud.boss.armor > 0 && (
              <div className="mt-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#8A4D06] leading-none mb-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Shield className="w-3 h-3 text-[#C26A08]" />
                    <span>Paketband-Panzerung</span>
                  </span>
                  <span className="font-mono-nums">
                    {hud.boss.armor}/{hud.boss.maxArmor}
                  </span>
                </div>
                <div className="h-2 w-full bg-[#E5DAC4] border border-[#3C2E22] rounded-[1px] overflow-hidden">
                  <div
                    className="h-full bg-[#D97706] transition-transform duration-150 origin-left"
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, hud.boss.armor / hud.boss.maxArmor)
                      )})`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="mt-1.5 h-2.5 w-full bg-[#E5DAC4] border border-[#3C2E22] rounded-[1px] overflow-hidden">
              <div
                className="h-full transition-transform duration-150 origin-left"
                style={{
                  transform: `scaleX(${Math.max(
                    0,
                    Math.min(1, hud.boss.hp / Math.max(1, hud.boss.maxHp))
                  )})`,
                  backgroundColor: hud.boss.phase === 3 ? '#991B1B' : '#B82924',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== SECTOR / GATE BANNER (TAPED PAPER STRIP) ==================== */}
      {hud.waveBanner && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 text-center ${
            hud.boss?.active ? 'top-28' : 'top-20'
          }`}
        >
          <div
            className="relative diy-sticky px-6 py-1.5 rounded-xs"
            style={{ transform: 'rotate(-0.8deg)' }}
          >
            <TapeStrip className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-20 h-4" rotate={2} tone="cream" />
            <p className="font-display text-2xl sm:text-3xl font-bold text-[#231A13] whitespace-nowrap leading-tight">
              {hud.waveBanner}
            </p>
          </div>
        </div>
      )}

      {/* Pickup / Gate / Reload Notice Slip */}
      {hud.noticeText && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2">
          <div className="diy-paper px-4 py-1 rounded-xs text-xs font-bold text-[#231A13] whitespace-nowrap">
            {hud.noticeText}
          </div>
        </div>
      )}

      {/* ==================== CENTER REACTIVE CROSSHAIR + HITMARKER ==================== */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <div
          className="w-1 h-1 rounded-full shadow-[0_0_2px_#000]"
          style={{
            backgroundColor: hud.adsAmount > 0.55 ? '#DC2626' : '#F7F1E3',
          }}
        />

        <div
          className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-[#F7F1E3] shadow-[0_0_2px_#000]"
          style={{ bottom: `${gapPx + 2}px`, opacity: tickOpacity }}
        />
        <div
          className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-[#F7F1E3] shadow-[0_0_2px_#000]"
          style={{ top: `${gapPx + 2}px`, opacity: tickOpacity }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-[#F7F1E3] shadow-[0_0_2px_#000]"
          style={{ right: `${gapPx + 2}px`, opacity: tickOpacity }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-[#F7F1E3] shadow-[0_0_2px_#000]"
          style={{ left: `${gapPx + 2}px`, opacity: tickOpacity }}
        />

        {hud.hitMarker !== 'none' && (
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            <line x1="4" y1="4" x2="10" y2="10" stroke={hitColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="24" y1="4" x2="18" y2="10" stroke={hitColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="4" y1="24" x2="10" y2="18" stroke={hitColor} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="24" y1="24" x2="18" y2="18" stroke={hitColor} strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        )}

        {/* Hand-Inked Reload Progress Slip */}
        {hud.isReloading && (
          <div className="absolute top-7 left-1/2 -translate-x-1/2 w-28 diy-paper px-2 py-1 rounded-xs">
            <div className="h-1.5 w-full bg-[#DED3BD] border border-[#3C2E22] overflow-hidden">
              <div
                className="h-full bg-[#B82924]"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
            <p className="mt-0.5 text-center text-[11px] font-bold text-[#231A13] leading-none">
              Nachladen...
            </p>
          </div>
        )}

        {/* Tactile F-Key Cover Prompt Slip */}
        {!hud.isReloading && hud.coverPrompt && (
          <div className="absolute top-8 left-1/2 -translate-x-1/2 diy-sticky px-2.5 py-1 rounded-xs flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-mono-nums text-[11px] font-bold px-1.5 py-0.5 bg-[#F6EFE0] text-[#1E150E] border border-[#231A13] rounded-[1px] leading-none">
              F
            </span>
            <span className="text-xs font-bold text-[#231A13] leading-none">
              {hud.coverPrompt}
            </span>
          </div>
        )}
      </div>

      {/* ==================== BOTTOM CORNERS: COMPACT HEALTH & AMMO TAGS ==================== */}
      <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4">
        {/* Bottom-Left: Taped Paper Health Plaster Tag */}
        <div className="relative diy-paper w-56 px-3.5 py-2.5 rounded-xs">
          <TapeStrip className="absolute -top-2.5 left-4 w-16 h-4" rotate={3} tone="kraft" />
          <div className="flex items-baseline justify-between mb-1">
            <span
              className={`font-display text-lg font-bold leading-none ${
                lowHp ? 'text-[#B82924]' : 'text-[#231A13]'
              }`}
            >
              {lowHp ? 'Kritisch!' : 'Gesundheit'}
            </span>
            <span
              className={`font-mono-nums text-base font-bold ${
                lowHp ? 'text-[#B82924]' : 'text-[#231A13]'
              }`}
            >
              {hud.hp}
              <span className="text-xs font-normal text-[#6B5846]">/{hud.maxHp}</span>
            </span>
          </div>
          <div className="h-2.5 w-full bg-[#E5DAC4] border border-[#3C2E22] rounded-[1px] overflow-hidden">
            <div
              className="h-full transition-transform duration-150 origin-left"
              style={{
                transform: `scaleX(${hpPct / 100})`,
                backgroundColor: lowHp ? '#B82924' : '#286B53',
              }}
            />
          </div>
          {hud.inCover ? (
            <p className="mt-1 text-[11px] font-bold text-[#1E533F] leading-none">
              {hud.isCoverPeeking
                ? 'Deckung · Ausspähen & Feuern'
                : hud.coverMode === 'low'
                ? 'In Deckung (flach) · Zielen/Feuern zum Spähen'
                : 'In Deckung (Ecke) · Zielen/Feuern zum Spähen'}
            </p>
          ) : (
            hud.isCrouching && (
              <p className="mt-1 text-[11px] font-bold text-[#4A3A2C] leading-none">
                Geduckt (C)
              </p>
            )
          )}
        </div>

        {/* Unobtrusive pointer-lock paper slip when unlocked */}
        {!hud.isPointerLocked && (
          <div className="hidden md:block diy-paper px-3.5 py-1.5 rounded-xs text-xs font-bold text-[#3A2D21]">
            Klicke ins Level · WASD Laufen · F Deckung · Maus Zielen &amp; Feuern
          </div>
        )}

        {/* Bottom-Right: Taped Kraft-Cardboard Ammo & 1–3 Slot Tag */}
        <div className="relative diy-cardboard min-w-[262px] px-3.5 py-2.5 rounded-xs">
          <TapeStrip className="absolute -top-2.5 right-4 w-16 h-4" rotate={-4} tone="cream" />
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-xl font-bold text-[#1E150E] leading-none truncate max-w-[155px]">
              {activeSpec.name}
            </span>
            <div className="font-mono-nums text-right shrink-0">
              <span
                className={`text-2xl font-bold leading-none ${
                  activeAmmo.mag === 0 ? 'text-[#A8201A]' : 'text-[#1E150E]'
                }`}
              >
                {activeAmmo.mag}
              </span>
              <span className="text-xs font-bold text-[#4D3A27] ml-1">
                / {activeSpec.maxReserve === -1 ? '∞' : activeAmmo.reserve}
              </span>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-dashed border-[#4A3521]/45 flex items-center justify-between gap-2 text-xs">
            {WEAPON_ORDER.map((id) => {
              const spec = hud.weaponSpecs[id];
              const isUnlocked = hud.unlockedSlots.includes(id);
              const isSelected = id === hud.activeWeapon && isUnlocked;

              if (!isUnlocked) {
                return (
                  <div
                    key={id}
                    className="flex items-center gap-1 whitespace-nowrap text-[#6B543D]/70"
                    title={`Waffenslot ${spec.slot} in der Werkbank freischaltbar`}
                  >
                    <span className="font-mono-nums text-[11px] px-1.5 py-0.5 border rounded-[1px] bg-[#C5A77B]/65 text-[#5D4732] border-[#6A5035]/45 inline-flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      {spec.slot}
                    </span>
                    <span className="text-[11px]">Gesperrt</span>
                  </div>
                );
              }

              return (
                <div
                  key={id}
                  className={`flex items-center gap-1 whitespace-nowrap ${
                    isSelected ? 'text-[#1E150E] font-bold' : 'text-[#5A442E]'
                  }`}
                >
                  <span
                    className={`font-mono-nums text-[11px] px-1.5 py-0.5 border rounded-[1px] ${
                      isSelected
                        ? 'bg-[#F6EFE0] text-[#1E150E] border-[#231A13] font-bold'
                        : 'bg-[#CFAF80] text-[#4A3623] border-[#6A5035]/60'
                    }`}
                  >
                    {spec.slot}
                  </span>
                  <span className="max-w-[78px] truncate">{spec.shortName}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
