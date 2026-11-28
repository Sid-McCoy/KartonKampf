import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  Expand,
  Lock,
  Play,
  RotateCcw,
  Shuffle,
  Unlock,
  X,
} from 'lucide-react';
import { WEAPON_ORDER, WeaponId } from '../game/types';
import {
  applyOwnedPartsFromPreset,
  createRandomUnlockedBlueprint,
  createStarterBlueprint,
  getPartPrice,
  getPresetOwnership,
  getSlotPrice,
  isPartUnlocked,
  isSlotUnlocked,
  SaveSlotData,
} from '../game/progression';
import {
  BARREL_PARTS,
  CATEGORY_LABELS,
  computeWeaponSpec,
  DESIGNER_CATEGORIES,
  DesignerCategory,
  FINISH_OPTIONS,
  GRIP_PARTS,
  MAGAZINE_PARTS,
  MUZZLE_PARTS,
  PartMeta,
  PRESET_BLUEPRINTS,
  RAIL_ACC_PARTS,
  RECEIVER_PARTS,
  SIGHT_PARTS,
  SnapSocketId,
  WeaponBlueprint,
  WeaponFinishId,
  WeaponLoadout,
} from '../game/weaponCatalog';
import { WeaponWorkbenchEngine } from '../game/WeaponWorkbenchEngine';
import { CoffeeStain, Paperclip, RubberStamp, TapeStrip } from './CraftPaperUI';

interface WeaponDesignerOverlayProps {
  saveSlot: SaveSlotData;
  muted: boolean;
  onChangeLoadout: (next: WeaponLoadout) => void;
  onUnlockPart: (category: DesignerCategory, partId: string) => boolean;
  onUnlockSlot: (slotId: WeaponId) => boolean;
  onClose: () => void;
  onStartGame: () => void;
}

interface LockedPreviewState {
  category: DesignerCategory;
  partId: string;
  partName: string;
  price: number;
}

function getPartsForCategory(category: DesignerCategory): PartMeta[] {
  switch (category) {
    case 'receiver':
      return RECEIVER_PARTS;
    case 'barrel':
      return BARREL_PARTS;
    case 'muzzle':
      return MUZZLE_PARTS;
    case 'magazine':
      return MAGAZINE_PARTS;
    case 'sight':
      return SIGHT_PARTS;
    case 'grip':
      return GRIP_PARTS;
    case 'railLeft':
    case 'railRight':
      return RAIL_ACC_PARTS;
    case 'finish':
      return [];
  }
}

export const WeaponDesignerOverlay: React.FC<WeaponDesignerOverlayProps> = ({
  saveSlot,
  muted,
  onChangeLoadout,
  onUnlockPart,
  onUnlockSlot,
  onClose,
  onStartGame,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WeaponWorkbenchEngine | null>(null);

  const loadout = saveSlot.loadout;
  const inventory = saveSlot.unlockedParts;
  const currency = saveSlot.currency;

  const [activeSlot, setActiveSlot] = useState<WeaponId>('blaster');
  const [activeCategory, setActiveCategory] = useState<DesignerCategory>('receiver');
  const [exploded, setExploded] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hoveredSocket, setHoveredSocket] = useState<SnapSocketId | null>(null);
  const [previewLocked, setPreviewLocked] = useState<LockedPreviewState | null>(null);
  const [draggingPart, setDraggingPart] = useState<{
    category: DesignerCategory;
    partId: string;
    label: string;
  } | null>(null);
  const [snapToast, setSnapToast] = useState<{ stamp: string; text: string; tone: 'green' | 'amber' } | null>(null);
  const toastTimerRef = useRef<number>(0);

  const activeSlotUnlocked = isSlotUnlocked(saveSlot, activeSlot);
  const equippedBlueprint = loadout[activeSlot];

  // Display blueprint merges any temporary locked-item 3D preview without mutating saved loadout
  const displayedBlueprint: WeaponBlueprint = useMemo(() => {
    if (!previewLocked || !activeSlotUnlocked) return equippedBlueprint;
    if (previewLocked.category === 'finish') {
      return { ...equippedBlueprint, finish: previewLocked.partId as WeaponFinishId };
    }
    return { ...equippedBlueprint, [previewLocked.category]: previewLocked.partId };
  }, [activeSlotUnlocked, equippedBlueprint, previewLocked]);

  const computedSpec = useMemo(
    () => computeWeaponSpec(displayedBlueprint, activeSlot),
    [displayedBlueprint, activeSlot]
  );

  // Mount dedicated 3D Workbench Engine once while designer is open
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new WeaponWorkbenchEngine(
      el,
      loadout[activeSlot],
      activeSlot,
      muted,
      {
        onSelectCategory: (cat) => {
          setPreviewLocked(null);
          setActiveCategory(cat);
          setDockCollapsed(false);
        },
        onHoverSocket: (socket) => {
          setHoveredSocket(socket);
        },
      }
    );
    engine.setActiveCategory(activeCategory);
    engineRef.current = engine;

    return () => {
      window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once for stable WebGL lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    engineRef.current?.setActiveCategory(activeCategory);
  }, [activeCategory]);

  useEffect(() => {
    engineRef.current?.setExploded(exploded);
  }, [exploded]);

  // Keep 3D weapon synced when switching slots or cancelling/changing locked previews
  const prevSlotRef = useRef<WeaponId>(activeSlot);
  useEffect(() => {
    if (prevSlotRef.current !== activeSlot) {
      prevSlotRef.current = activeSlot;
      setPreviewLocked(null);
      engineRef.current?.updateBlueprint(loadout[activeSlot], activeSlot, null);
    }
  }, [activeSlot, loadout]);

  const showToast = useCallback(
    (text: string, stamp = 'EINGERASTET', tone: 'green' | 'amber' = 'green') => {
      setSnapToast({ stamp, text, tone });
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setSnapToast(null), 2200);
    },
    []
  );

  const cancelLockedPreview = useCallback(() => {
    setPreviewLocked(null);
    engineRef.current?.updateBlueprint(loadout[activeSlot], activeSlot, null);
  }, [activeSlot, loadout]);

  const handleCategoryChange = useCallback(
    (cat: DesignerCategory) => {
      if (previewLocked) {
        setPreviewLocked(null);
        engineRef.current?.updateBlueprint(loadout[activeSlot], activeSlot, null);
      }
      setActiveCategory(cat);
    },
    [activeSlot, loadout, previewLocked]
  );

  const applyBlueprintUpdate = useCallback(
    (
      nextBp: WeaponBlueprint,
      snappedPart: SnapSocketId | 'receiver' | 'finish' | null,
      toastLabel?: string,
      toastStamp = 'EINGERASTET',
      toastTone: 'green' | 'amber' = 'green'
    ) => {
      const updated: WeaponLoadout = {
        ...loadout,
        [activeSlot]: nextBp,
      };
      setPreviewLocked(null);
      onChangeLoadout(updated);
      engineRef.current?.updateBlueprint(nextBp, activeSlot, snappedPart);
      if (toastLabel) {
        showToast(toastLabel, toastStamp, toastTone);
      }
    },
    [activeSlot, loadout, onChangeLoadout, showToast]
  );

  const handleSelectPart = useCallback(
    (category: DesignerCategory, partId: string, partName: string) => {
      if (!activeSlotUnlocked) return;

      const unlocked = isPartUnlocked(inventory, category, partId);
      if (!unlocked) {
        const price = getPartPrice(category, partId);
        const nextPreviewBp: WeaponBlueprint =
          category === 'finish'
            ? { ...equippedBlueprint, finish: partId as WeaponFinishId }
            : { ...equippedBlueprint, [category]: partId };
        setPreviewLocked({ category, partId, partName, price });
        engineRef.current?.updateBlueprint(nextPreviewBp, activeSlot, category);
        return;
      }

      if (category === 'finish') {
        const nextBp: WeaponBlueprint = {
          ...equippedBlueprint,
          finish: partId as WeaponFinishId,
        };
        applyBlueprintUpdate(nextBp, 'finish', `Finish: ${partName}`);
        return;
      }

      const nextBp: WeaponBlueprint = {
        ...equippedBlueprint,
        [category]: partId,
      };
      applyBlueprintUpdate(
        nextBp,
        category,
        `${CATEGORY_LABELS[category]}: ${partName}`
      );
    },
    [activeSlot, activeSlotUnlocked, applyBlueprintUpdate, equippedBlueprint, inventory]
  );

  const handleBuyPart = useCallback(
    (category: DesignerCategory, partId: string, partName: string) => {
      const price = getPartPrice(category, partId);
      if (currency < price) {
        engineRef.current?.playLockedSound();
        showToast(
          `Es fehlen noch ${(price - currency).toLocaleString('de-DE')} Papp-Taler`,
          'ZU TEUER',
          'amber'
        );
        return;
      }

      const ok = onUnlockPart(category, partId);
      if (!ok) {
        engineRef.current?.playLockedSound();
        return;
      }

      engineRef.current?.playPurchaseSound();
      const nextBp: WeaponBlueprint =
        category === 'finish'
          ? { ...equippedBlueprint, finish: partId as WeaponFinishId }
          : { ...equippedBlueprint, [category]: partId };
      applyBlueprintUpdate(
        nextBp,
        category,
        `${partName} freigeschaltet & montiert!`,
        'FREIGESCHALTET',
        'amber'
      );
    },
    [applyBlueprintUpdate, currency, equippedBlueprint, onUnlockPart, showToast]
  );

  const handleBuySlot = useCallback(
    (slotId: WeaponId) => {
      const price = getSlotPrice(slotId);
      if (currency < price) {
        engineRef.current?.playLockedSound();
        showToast(
          `Noch ${(price - currency).toLocaleString('de-DE')} Papp-Taler nötig`,
          'ZU TEUER',
          'amber'
        );
        return;
      }

      const ok = onUnlockSlot(slotId);
      if (!ok) {
        engineRef.current?.playLockedSound();
        return;
      }

      const slotNum = slotId === 'shotgun' ? 2 : 3;
      engineRef.current?.playPurchaseSound();
      engineRef.current?.updateBlueprint(loadout[slotId], slotId, 'receiver');
      showToast(
        `Waffenslot ${slotNum} dauerhaft freigeschaltet!`,
        'FREIGESCHALTET',
        'amber'
      );
    },
    [currency, loadout, onUnlockSlot, showToast]
  );

  const handleNameChange = useCallback(
    (name: string) => {
      if (!activeSlotUnlocked) return;
      const nextBp: WeaponBlueprint = { ...equippedBlueprint, name: name.slice(0, 26) };
      onChangeLoadout({ ...loadout, [activeSlot]: nextBp });
    },
    [activeSlot, activeSlotUnlocked, equippedBlueprint, loadout, onChangeLoadout]
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      if (!activeSlotUnlocked) return;
      const preset = PRESET_BLUEPRINTS.find((p) => p.id === presetId);
      if (!preset) return;
      const { blueprint, appliedCount, totalCount } = applyOwnedPartsFromPreset(
        preset,
        inventory,
        equippedBlueprint
      );
      if (appliedCount === totalCount) {
        applyBlueprintUpdate(blueprint, 'receiver', `Vorlage: ${preset.label}`);
      } else {
        applyBlueprintUpdate(
          blueprint,
          'receiver',
          `${preset.label}: ${appliedCount}/${totalCount} freigeschaltete Teile montiert`,
          'TEILWEISE',
          'amber'
        );
      }
    },
    [activeSlotUnlocked, applyBlueprintUpdate, equippedBlueprint, inventory]
  );

  const handleRandomize = useCallback(() => {
    if (!activeSlotUnlocked) return;
    const rnd = createRandomUnlockedBlueprint(inventory);
    applyBlueprintUpdate(rnd, 'receiver', `Zufalls-Bauplan (Besitz): ${rnd.name}`);
  }, [activeSlotUnlocked, applyBlueprintUpdate, inventory]);

  const handleResetSlot = useCallback(() => {
    if (!activeSlotUnlocked) return;
    const slotNum = activeSlot === 'blaster' ? 1 : activeSlot === 'shotgun' ? 2 : 3;
    const def = createStarterBlueprint(
      slotNum === 1 ? 'Standard-Blaster' : `Bastel-Waffe ${slotNum}`
    );
    applyBlueprintUpdate(def, 'receiver', `Auf Standard zurückgesetzt`);
  }, [activeSlot, activeSlotUnlocked, applyBlueprintUpdate]);

  const handleTestFire = useCallback(() => {
    engineRef.current?.testFire();
  }, []);

  const handleViewportDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!draggingPart || !activeSlotUnlocked) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (draggingPart.category !== 'receiver' && draggingPart.category !== 'finish') {
        engineRef.current?.showDragPreview(draggingPart.category, draggingPart.partId);
      }
    },
    [activeSlotUnlocked, draggingPart]
  );

  const handleViewportDragLeave = useCallback(() => {
    engineRef.current?.showDragPreview(null, null);
  }, []);

  const handleViewportDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      engineRef.current?.showDragPreview(null, null);
      if (!draggingPart || !activeSlotUnlocked) return;
      handleSelectPart(draggingPart.category, draggingPart.partId, draggingPart.label);
      setDraggingPart(null);
    },
    [activeSlotUnlocked, draggingPart, handleSelectPart]
  );

  const partsList = getPartsForCategory(activeCategory);
  const equippedPartId =
    activeCategory === 'finish'
      ? equippedBlueprint.finish
      : equippedBlueprint[activeCategory];

  const totalShotDamage = computedSpec.damage * computedSpec.pellets;
  const statBars = [
    {
      label: 'Schaden',
      valueText:
        computedSpec.pellets > 1
          ? `${computedSpec.damage}×${computedSpec.pellets}`
          : `${computedSpec.damage}`,
      pct: Math.min(100, Math.round((totalShotDamage / 130) * 100)),
    },
    {
      label: 'Feuerrate',
      valueText: `${computedSpec.fireRate.toFixed(1)}/s`,
      pct: Math.min(100, Math.round((computedSpec.fireRate / 14) * 100)),
    },
    {
      label: 'Präzision',
      valueText: `${Math.max(10, Math.round((1 - computedSpec.spread / 0.11) * 100))}%`,
      pct: Math.max(10, Math.min(100, Math.round((1 - computedSpec.spread / 0.11) * 100))),
    },
    {
      label: 'Stabilität',
      valueText: `${Math.max(12, Math.round((1 - computedSpec.recoilKick / 0.28) * 100))}%`,
      pct: Math.max(12, Math.min(100, Math.round((1 - computedSpec.recoilKick / 0.28) * 100))),
    },
  ];

  const activeSlotNumber = activeSlot === 'blaster' ? 1 : activeSlot === 'shotgun' ? 2 : 3;
  const activeSlotPrice = getSlotPrice(activeSlot);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#1A140F] select-none">
      {/* Full-Viewport 3D Workbench Canvas (100% unobstructed center) */}
      <div
        ref={mountRef}
        onDragOver={handleViewportDragOver}
        onDragLeave={handleViewportDragLeave}
        onDrop={handleViewportDrop}
        className="absolute inset-0 w-full h-full"
        aria-label="3D Waffen-Werkbank"
      />

      {/* ==================== TOP BAR: HANDWRITTEN PAPER WORKBENCH HEADER & SHOP WALLET ==================== */}
      <header className="relative z-10 diy-paper border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="diy-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Menü</span>
          </button>

          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#231A13] leading-none whitespace-nowrap shrink-0">
            Waffen-Werkbank
          </h1>

          {/* Live Papp-Taler Balance Tag */}
          <div className="diy-sticky px-3 py-1 rounded-xs inline-flex items-center gap-1.5 shrink-0">
            <Coins className="w-4 h-4 text-[#9A5B0A]" />
            <span className="font-mono-nums text-sm font-bold text-[#8A4D06]">
              {currency.toLocaleString('de-DE')}
            </span>
            <span className="text-[11px] font-bold text-[#5C4727]">Papp-Taler</span>
          </div>

          {/* 3 Kraft-Cardboard Loadout Slot Tabs (Locked Slots show price) */}
          <div className="flex items-center gap-1 p-1 bg-[#E5D7BC] border border-[#5A4634] rounded-xs">
            {WEAPON_ORDER.map((slotId, i) => {
              const isCurrent = slotId === activeSlot;
              const unlocked = isSlotUnlocked(saveSlot, slotId);
              const slotName = loadout[slotId].name;
              const price = getSlotPrice(slotId);
              return (
                <button
                  key={slotId}
                  type="button"
                  onClick={() => setActiveSlot(slotId)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-[1px] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    isCurrent
                      ? 'bg-[#E6B84C] text-[#1E150E] border border-[#231A13] shadow-[1px_1px_0_#231A13]'
                      : unlocked
                      ? 'text-[#4A3828] hover:text-[#231A13] hover:bg-[#F5ECD9]'
                      : 'text-[#6A5542] bg-[#DDD0B5]/70 hover:bg-[#EFE3CA]'
                  }`}
                >
                  {unlocked ? (
                    <>
                      <span className="font-mono-nums">{i + 1}.</span>
                      <span className="max-w-[92px] inline-block align-bottom truncate">
                        {slotName}
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3 text-[#8C201B]" />
                      <span className="font-mono-nums">
                        Slot {i + 1} · {price.toLocaleString('de-DE')}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Quick Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeSlotUnlocked && (
            <>
              <input
                type="text"
                value={equippedBlueprint.name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Waffenname..."
                aria-label="Waffenname"
                className="w-32 sm:w-40 px-2.5 py-1.5 text-xs font-bold text-[#231A13] bg-[#FBF4D9] border border-[#4A3826] rounded-xs focus:outline-none focus:border-[#B82924]"
              />

              <select
                aria-label="Vorlage laden"
                value=""
                onChange={(e) => handleApplyPreset(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-bold text-[#231A13] bg-[#EFE4CE] border border-[#4A3826] rounded-xs focus:outline-none focus:border-[#B82924] cursor-pointer"
              >
                <option value="" disabled>
                  Vorlagen…
                </option>
                {PRESET_BLUEPRINTS.map((p) => {
                  const own = getPresetOwnership(p, inventory);
                  return (
                    <option key={p.id} value={p.id}>
                      {p.label} ({own.ownedCount}/{own.totalCount})
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={handleRandomize}
                title="Zufalls-Bauplan aus deinen freigeschalteten Teilen"
                className="diy-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Zufall</span>
              </button>

              <button
                type="button"
                onClick={handleResetSlot}
                title="Auf Standard-Bauteile zurücksetzen"
                className="diy-btn-secondary p-1.5 rounded-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-xs border transition-colors cursor-pointer whitespace-nowrap ${
              exploded
                ? 'bg-[#286B53] text-[#FAF4E8] border-[#1A2E25] shadow-[2px_2px_0_#1A2E25]'
                : 'diy-btn-secondary'
            }`}
          >
            <Expand className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Explosionsansicht</span>
          </button>

          <button
            type="button"
            onClick={handleTestFire}
            className="diy-btn-danger inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Testschuss</span>
          </button>

          <button
            type="button"
            onClick={onStartGame}
            className="diy-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-display font-bold rounded-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Ins Spiel</span>
          </button>
        </div>
      </header>

      {/* ==================== VIEWPORT HINT, LOCKED PREVIEW BANNER & SNAP TOAST ==================== */}
      <div className="relative z-10 pointer-events-none flex flex-col items-center mt-3 gap-2 px-4">
        <div className="diy-paper px-3.5 py-1 text-xs font-bold text-[#3A2C20] rounded-xs">
          {!activeSlotUnlocked
            ? `Waffenslot ${activeSlotNumber} ist noch gesperrt — unten freischalten, um ihn auszurüsten`
            : previewLocked
            ? `3D-Vorschau (gesperrt): ${previewLocked.partName} · ${previewLocked.price.toLocaleString('de-DE')} Papp-Taler`
            : draggingPart
            ? `Auf die Waffe ziehen zum Einrasten · Steckplatz: ${CATEGORY_LABELS[draggingPart.category]}`
            : hoveredSocket
            ? `3D-Steckplatz anklicken: ${CATEGORY_LABELS[hoveredSocket]}`
            : 'Drehen mit Maus · Gesperrte Teile anklicken für 3D-Vorschau & Freischaltung'}
        </div>

        {/* Interactive Unlock Bar when previewing a locked part or finish */}
        {previewLocked && activeSlotUnlocked && (
          <div className="pointer-events-auto diy-sticky px-4 py-2 rounded-xs flex flex-wrap items-center justify-center gap-3 shadow-md">
            <div className="flex items-center gap-2 text-xs font-bold text-[#231A13]">
              <Lock className="w-3.5 h-3.5 text-[#8C201B]" />
              <span>
                3D-Vorschau: <strong>{previewLocked.partName}</strong>
              </span>
              <span className="font-mono-nums text-[#8A4D06]">
                ({previewLocked.price.toLocaleString('de-DE')} Papp-Taler)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleBuyPart(
                    previewLocked.category,
                    previewLocked.partId,
                    previewLocked.partName
                  )
                }
                disabled={currency < previewLocked.price}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-xs cursor-pointer ${
                  currency >= previewLocked.price
                    ? 'diy-btn-primary'
                    : 'bg-[#D8CDB8] text-[#6B5A48] border border-[#8E7A65] cursor-not-allowed'
                }`}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>
                  {currency >= previewLocked.price
                    ? `Freischalten (${previewLocked.price.toLocaleString('de-DE')} Taler)`
                    : `Noch ${(previewLocked.price - currency).toLocaleString('de-DE')} Taler fehlen`}
                </span>
              </button>

              <button
                type="button"
                onClick={cancelLockedPreview}
                className="diy-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-xs cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Abbrechen</span>
              </button>
            </div>
          </div>
        )}

        {snapToast && (
          <div className="diy-sticky px-3.5 py-1 rounded-xs flex items-center gap-2">
            <RubberStamp label={snapToast.stamp} tone={snapToast.tone} rotate={-3} size="sm" />
            <span className="text-xs font-bold text-[#231A13]">{snapToast.text}</span>
          </div>
        )}
      </div>

      {/* ==================== COLLAPSIBLE SKETCHBOOK BOTTOM DOCK ==================== */}
      <div className="mt-auto relative z-10 flex flex-col items-center px-3 sm:px-4 pb-3 pointer-events-none">
        {/* Paper folder pull-tab handle */}
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto diy-cardboard border-b-0 inline-flex items-center gap-1.5 px-4 py-1 text-xs font-bold text-[#1E150E] rounded-t-xs cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-[#8C201B]" />
              <span>Skizzenbuch &amp; Shop öffnen</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-[#8C201B]" />
              <span>Freie 3D-Ansicht</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <section className="relative pointer-events-auto w-full max-w-[1160px] diy-grid-paper rounded-xs p-4">
            <TapeStrip className="hidden md:block absolute -top-3 left-8 w-20 h-5" rotate={-4} tone="cream" />
            <TapeStrip className="hidden md:block absolute -top-3 right-10 w-20 h-5" rotate={5} tone="yellow" />
            <CoffeeStain className="hidden lg:block absolute -bottom-5 -right-3" size={102} rotate={24} opacity={0.16} />

            {/* LOCKED WEAPON SLOT PURCHASE PANEL */}
            {!activeSlotUnlocked ? (
              <div className="relative z-10 py-4 px-2 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2">
                    <RubberStamp label={`SLOT ${activeSlotNumber} GESPERRT`} tone="red" rotate={-2} size="sm" />
                    <span className="font-mono-nums text-sm font-bold text-[#8A4D06] inline-flex items-center gap-1">
                      <Coins className="w-4 h-4" />
                      {activeSlotPrice.toLocaleString('de-DE')} Papp-Taler
                    </span>
                  </div>
                  <h2 className="font-display text-3xl font-bold text-[#231A13] mt-2 leading-tight">
                    Waffenslot {activeSlotNumber} dauerhaft freischalten
                  </h2>
                  <p className="mt-1.5 text-sm text-[#3E3024] leading-relaxed">
                    {activeSlotNumber === 2
                      ? 'Trage eine zweite eigene Waffe in den Einsatz (Taste 2 oder Mausrad) — ideal für eine Nahkampf-Schrotflinte oder ein Scharfschützen-Setup neben deinem Standard-Blaster.'
                      : 'Komplettiere dein 3-Waffen-Arsenal (Taste 3 oder Mausrad), um für jede Distanz und Gegnerwelle perfekt ausgerüstet zu sein.'}{' '}
                    Alle bereits freigeschalteten Bauteile &amp; Skins stehen sofort auch für diesen Slot bereit.
                  </p>
                </div>

                <div className="diy-sticky p-4 rounded-xs min-w-[250px] flex flex-col gap-2.5 shrink-0">
                  <div className="flex items-baseline justify-between text-xs font-bold text-[#4B3A23]">
                    <span>Dein Guthaben</span>
                    <span className="font-mono-nums text-base text-[#8A4D06]">
                      {currency.toLocaleString('de-DE')} Taler
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-xs font-bold text-[#4B3A23]">
                    <span>Preis Slot {activeSlotNumber}</span>
                    <span className="font-mono-nums text-base text-[#231A13]">
                      {activeSlotPrice.toLocaleString('de-DE')} Taler
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBuySlot(activeSlot)}
                    disabled={currency < activeSlotPrice}
                    className={`mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 font-display text-xl font-bold rounded-xs ${
                      currency >= activeSlotPrice
                        ? 'diy-btn-primary cursor-pointer'
                        : 'bg-[#D8CDB8] text-[#6B5A48] border border-[#8E7A65] cursor-not-allowed'
                    }`}
                  >
                    {currency >= activeSlotPrice ? (
                      <>
                        <Unlock className="w-4 h-4" />
                        <span>Slot {activeSlotNumber} freischalten</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>
                          Noch {(activeSlotPrice - currency).toLocaleString('de-DE')} fehlen
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Row 1: Kraft File-Folder Category Tabs + Live Unboxed Spec Readout */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-dashed border-[#5E4A39]/45">
                  <div className="flex flex-wrap items-center gap-1">
                    {DESIGNER_CATEGORIES.map((cat) => {
                      const isActive = cat === activeCategory;
                      const catItems =
                        cat === 'finish'
                          ? FINISH_OPTIONS.map((f) => f.id)
                          : getPartsForCategory(cat).map((p) => p.id);
                      const ownedInCat = catItems.filter((id) =>
                        isPartUnlocked(inventory, cat, id)
                      ).length;

                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleCategoryChange(cat)}
                          className={`px-2.5 py-1 text-xs font-bold rounded-xs transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                            isActive
                              ? 'bg-[#231A13] text-[#F6EFE0] border border-[#231A13]'
                              : 'bg-[#E9DEC7] text-[#3E2F23] border border-[#8E775E]/60 hover:bg-[#F5E9CE] hover:text-[#1E150E]'
                          }`}
                        >
                          <span>{CATEGORY_LABELS[cat]}</span>
                          <span
                            className={`font-mono-nums text-[10px] ${
                              isActive ? 'text-[#E6B84C]' : 'text-[#6B5744]'
                            }`}
                          >
                            {ownedInCat}/{catItems.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Clean unboxed tabular weapon readout */}
                  <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold text-[#524032]">
                    {previewLocked && (
                      <span className="text-[#9A5B0A] bg-[#F8E7B5] border border-[#9A5B0A]/50 px-1.5 py-0.5 rounded-[1px]">
                        Vorschau-Werte
                      </span>
                    )}
                    <span className="text-[#8C201B]">
                      {computedSpec.automatic ? 'Vollautomatik' : 'Einzelschuss'}
                    </span>
                    <span className="text-[#8E775E]" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      Magazin{' '}
                      <strong className="font-mono-nums text-[#1E150E]">
                        {computedSpec.magSize}/
                        {computedSpec.maxReserve === -1 ? '∞' : computedSpec.maxReserve}
                      </strong>
                    </span>
                    <span className="text-[#8E775E]" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      Nachladen{' '}
                      <strong className="font-mono-nums text-[#1E150E]">
                        {computedSpec.reloadTime.toFixed(2)}s
                      </strong>
                    </span>
                    <span className="text-[#8E775E]" aria-hidden="true">
                      ·
                    </span>
                    <span
                      title={`Voller Schaden bis ${computedSpec.range} m · weicher Abfall bis ${computedSpec.maxRange} m`}
                    >
                      Reichweite{' '}
                      <strong className="font-mono-nums text-[#1E150E]">
                        {computedSpec.range}–{computedSpec.maxRange}m
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Row 2: Part / Finish Shop Index Cards + Clipped Sticky-Note Stat Card */}
                <div className="relative z-10 mt-3 grid grid-cols-1 lg:grid-cols-[1fr_242px] gap-4 items-stretch">
                  {activeCategory === 'finish' ? (
                    <div className="diy-scroll grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[228px] overflow-y-auto pr-1.5 pb-1">
                      {FINISH_OPTIONS.map((fin) => {
                        const unlocked = isPartUnlocked(inventory, 'finish', fin.id);
                        const price = getPartPrice('finish', fin.id);
                        const canAfford = currency >= price;
                        const isEquipped = equippedBlueprint.finish === fin.id && !previewLocked;
                        const isPreviewing =
                          previewLocked?.category === 'finish' &&
                          previewLocked.partId === fin.id;

                        return (
                          <div
                            key={fin.id}
                            onClick={() => handleSelectPart('finish', fin.id, fin.name)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectPart('finish', fin.id, fin.name);
                              }
                            }}
                            className={`p-3 rounded-xs text-left cursor-pointer flex flex-col justify-between gap-2 ${
                              isEquipped || isPreviewing
                                ? 'diy-card-active'
                                : unlocked
                                ? 'diy-card'
                                : 'bg-[#EFE6D4]/85 border border-dashed border-[#7E6852] hover:bg-[#F5ECD9]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="flex items-center gap-1 shrink-0">
                                  <span
                                    className="w-6 h-5 rounded-[1px] border border-[#231A13]"
                                    style={{ backgroundColor: fin.swatchHex }}
                                  />
                                  <span
                                    className="w-3 h-5 rounded-[1px] border border-[#231A13]"
                                    style={{ backgroundColor: fin.accentHex }}
                                  />
                                </div>
                                <p className="text-xs font-bold text-[#231A13] leading-snug break-words">
                                  {fin.name}
                                </p>
                              </div>

                              {unlocked ? (
                                isEquipped ? (
                                  <Check className="w-4 h-4 text-[#286B53] shrink-0" />
                                ) : (
                                  <span className="text-[11px] font-bold text-[#286B53] shrink-0">
                                    Besitz
                                  </span>
                                )
                              ) : (
                                <span
                                  className={`font-mono-nums text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                                    canAfford ? 'text-[#8A4D06]' : 'text-[#8C201B]'
                                  }`}
                                >
                                  <Lock className="w-3 h-3" />
                                  {price.toLocaleString('de-DE')}
                                </span>
                              )}
                            </div>

                            {!unlocked && (
                              <div className="pt-1.5 border-t border-dashed border-[#8E775E]/40 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-[#5E4A38]">
                                  {isPreviewing ? '3D-Vorschau aktiv' : 'Klick für 3D-Vorschau'}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleBuyPart('finish', fin.id, fin.name);
                                  }}
                                  disabled={!canAfford}
                                  className={`px-2 py-0.5 text-[11px] font-bold rounded-[1px] whitespace-nowrap ${
                                    canAfford
                                      ? 'diy-btn-primary cursor-pointer'
                                      : 'bg-[#D8CDB8] text-[#6B5A48] border border-[#8E7A65] cursor-not-allowed'
                                  }`}
                                >
                                  Freischalten
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="diy-scroll grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[228px] overflow-y-auto pr-1.5 pb-1">
                      {partsList.map((part) => {
                        const unlocked = isPartUnlocked(inventory, activeCategory, part.id);
                        const price = getPartPrice(activeCategory, part.id);
                        const canAfford = currency >= price;
                        const isEquipped =
                          equippedPartId === part.id &&
                          (!previewLocked || previewLocked.category !== activeCategory);
                        const isPreviewing =
                          previewLocked?.category === activeCategory &&
                          previewLocked.partId === part.id;

                        return (
                          <div
                            key={part.id}
                            role="button"
                            tabIndex={0}
                            draggable={unlocked}
                            onDragStart={(e) => {
                              if (!unlocked) return;
                              e.dataTransfer.setData('text/plain', part.id);
                              setDraggingPart({
                                category: activeCategory,
                                partId: part.id,
                                label: part.name,
                              });
                            }}
                            onDragEnd={() => {
                              setDraggingPart(null);
                              engineRef.current?.showDragPreview(null, null);
                            }}
                            onClick={() => handleSelectPart(activeCategory, part.id, part.name)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectPart(activeCategory, part.id, part.name);
                              }
                            }}
                            className={`p-2.5 rounded-xs text-left cursor-pointer flex flex-col justify-between gap-1.5 ${
                              isEquipped || isPreviewing
                                ? 'diy-card-active'
                                : unlocked
                                ? 'diy-card'
                                : 'bg-[#EFE6D4]/85 border border-dashed border-[#7E6852] hover:bg-[#F5ECD9]'
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[13px] font-bold text-[#231A13] leading-snug break-words">
                                  {part.name}
                                </p>
                                {unlocked ? (
                                  isEquipped ? (
                                    <span className="text-[11px] font-bold text-[#286B53] inline-flex items-center gap-0.5 shrink-0">
                                      <Check className="w-3.5 h-3.5" />
                                      Aktiv
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-bold text-[#5A4837] shrink-0">
                                      Besitz
                                    </span>
                                  )
                                ) : (
                                  <span
                                    className={`font-mono-nums text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                                      canAfford ? 'text-[#8A4D06]' : 'text-[#8C201B]'
                                    }`}
                                  >
                                    <Lock className="w-3 h-3" />
                                    {price.toLocaleString('de-DE')}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-[#463628] leading-snug break-words">
                                {part.summary}
                              </p>
                            </div>

                            <div className="pt-1 border-t border-dashed border-[#8E775E]/40 flex flex-wrap items-center justify-between gap-1.5">
                              <p className="text-[11px] font-mono-nums font-bold text-[#8C201B] leading-snug break-words">
                                {part.statsHint}
                              </p>

                              {!unlocked && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleBuyPart(activeCategory, part.id, part.name);
                                  }}
                                  disabled={!canAfford}
                                  className={`px-2 py-0.5 text-[11px] font-bold rounded-[1px] whitespace-nowrap ${
                                    canAfford
                                      ? 'diy-btn-primary cursor-pointer'
                                      : 'bg-[#D8CDB8] text-[#6B5A48] border border-[#8E7A65] cursor-not-allowed'
                                  }`}
                                >
                                  {canAfford ? 'Freischalten' : 'Gesperrt'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Clipped Handwritten Stat Sticky Card */}
                  <div className="relative diy-sticky p-3 rounded-xs flex flex-col justify-center gap-2">
                    <Paperclip className="hidden lg:block absolute -top-5 right-3" rotate={7} />
                    {statBars.map((s) => (
                      <div key={s.label}>
                        <div className="flex items-baseline justify-between text-[11px] font-bold mb-0.5">
                          <span className="text-[#4B3A23]">{s.label}</span>
                          <span className="font-mono-nums text-[#1E150E]">{s.valueText}</span>
                        </div>
                        <div className="h-2 w-full bg-[#E5D395] border border-[#3C2E22] rounded-[1px] overflow-hidden">
                          <div
                            className="h-full bg-[#286B53] transition-transform duration-150 origin-left"
                            style={{ transform: `scaleX(${s.pct / 100})` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
