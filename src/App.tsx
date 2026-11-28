import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { MenuOverlays, RunSummaryWithRecord } from './components/MenuOverlays';
import { TitleScreenOverlay } from './components/TitleScreenOverlay';
import { WeaponDesignerOverlay } from './components/WeaponDesignerOverlay';
import { CardboardFpsEngine } from './game/CardboardFpsEngine';
import { DEFAULT_CHALLENGE_CONFIG } from './game/difficulty';
import { generateRandomSeed } from './game/levelGenerator';
import {
  applyRunResultToSave,
  createNewSaveSlot,
  createStarterLoadout,
  getMostRecentSlotId,
  loadGlobalSettings,
  loadSaveStore,
  persistSaveStore,
  saveGlobalSettings,
  SaveSlotData,
  SaveSlotId,
  SaveStore,
  unlockPartInSave,
  unlockSlotInSave,
} from './game/progression';
import {
  GlobalSettings,
  HudSnapshot,
  LevelSize,
  MissionChallengeConfig,
  WeaponId,
} from './game/types';
import {
  computeLoadoutSpecs,
  DesignerCategory,
  WeaponLoadout,
} from './game/weaponCatalog';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CardboardFpsEngine | null>(null);

  const [settings, setSettings] = useState<GlobalSettings>(() => loadGlobalSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [saveStore, setSaveStore] = useState<SaveStore>(() => loadSaveStore());
  const saveStoreRef = useRef(saveStore);
  saveStoreRef.current = saveStore;

  // Dedicated Pre-Menu Title Screen ("Neues Spiel" & "Fortfahren" + 3 Notebook Save Slots)
  const [screen, setScreen] = useState<'title' | 'hub'>('title');
  const [selectedSlotId, setSelectedSlotId] = useState<SaveSlotId | null>(null);
  const selectedSlotIdRef = useRef<SaveSlotId | null>(selectedSlotId);
  selectedSlotIdRef.current = selectedSlotId;

  const activeSaveSlot: SaveSlotData | null =
    selectedSlotId !== null ? saveStore.slots[selectedSlotId] : null;
  const activeSaveRef = useRef<SaveSlotData | null>(activeSaveSlot);
  activeSaveRef.current = activeSaveSlot;

  const activeLoadout: WeaponLoadout = useMemo(
    () => activeSaveSlot?.loadout ?? createStarterLoadout(),
    [activeSaveSlot]
  );
  const activeLoadoutRef = useRef<WeaponLoadout>(activeLoadout);
  activeLoadoutRef.current = activeLoadout;

  const activeUnlockedSlots: WeaponId[] = useMemo(
    () => activeSaveSlot?.unlockedSlots ?? ['blaster'],
    [activeSaveSlot]
  );
  const activeUnlockedSlotsRef = useRef<WeaponId[]>(activeUnlockedSlots);
  activeUnlockedSlotsRef.current = activeUnlockedSlots;

  const activeChallenge: MissionChallengeConfig = useMemo(
    () => activeSaveSlot?.challenge ?? DEFAULT_CHALLENGE_CONFIG,
    [activeSaveSlot]
  );
  const activeChallengeRef = useRef<MissionChallengeConfig>(activeChallenge);
  activeChallengeRef.current = activeChallenge;

  const [levelSeed, setLevelSeed] = useState<string>(() => generateRandomSeed());
  const levelSeedRef = useRef(levelSeed);
  levelSeedRef.current = levelSeed;

  const [levelSize, setLevelSize] = useState<LevelSize>('medium');
  const levelSizeRef = useRef(levelSize);
  levelSizeRef.current = levelSize;

  const computedWeaponSpecs = useMemo(
    () => computeLoadoutSpecs(activeLoadout),
    [activeLoadout]
  );
  const [isDesignerOpen, setIsDesignerOpen] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const initialSpecs = computeLoadoutSpecs(createStarterLoadout());
    return {
      phase: 'menu',
      hp: 100,
      maxHp: 100,
      score: 0,
      runCurrency: 0,
      currencyToast: '',
      levelSeed: levelSeedRef.current,
      levelSize: levelSizeRef.current,
      sectorIndex: 1,
      totalSectors: 5,
      sectorName: 'Bastel-Schleuse',
      isSideRoom: false,
      objectiveText: '',
      enemiesRemaining: 0,
      alertedEnemies: 0,
      elapsedTime: 0,
      waveBanner: '',
      activeWeapon: 'blaster',
      unlockedSlots: ['blaster'],
      weaponSpecs: initialSpecs,
      ammo: {
        blaster: { mag: initialSpecs.blaster.magSize, reserve: initialSpecs.blaster.startReserve },
        shotgun: { mag: initialSpecs.shotgun.magSize, reserve: initialSpecs.shotgun.startReserve },
        mg: { mag: initialSpecs.mg.magSize, reserve: initialSpecs.mg.startReserve },
      },
      isReloading: false,
      reloadProgress: 0,
      isCrouching: false,
      inCover: false,
      coverMode: 'none',
      isCoverPeeking: false,
      coverPrompt: '',
      adsAmount: 0,
      crosshairSpread: 0,
      hitMarker: 'none',
      damageFlash: 0,
      noticeText: '',
      kills: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      isPointerLocked: false,
      webglLost: false,
      difficultyTier: 'normal',
      activeModifiers: [],
      currencyMultiplier: 1.0,
      boss: null,
      miniMap: {
        rooms: [],
        gates: [],
        playerGridX: 0,
        playerGridZ: 0,
        playerYaw: 0,
        goalUnlocked: false,
      },
    };
  });

  const [runSummary, setRunSummary] = useState<RunSummaryWithRecord | null>(null);

  const updateSaveStore = useCallback((updater: (prev: SaveStore) => SaveStore) => {
    setSaveStore((prev) => {
      const next = updater(prev);
      saveStoreRef.current = next;
      persistSaveStore(next);
      return next;
    });
  }, []);

  const creditPendingRunEarnings = useCallback(() => {
    const slotId = selectedSlotIdRef.current;
    const engine = engineRef.current;
    if (!slotId || !engine) return;
    const pending = engine.harvestPendingEarnings();
    if (pending.total <= 0) return;

    updateSaveStore((prev) => {
      const slot = prev.slots[slotId];
      if (!slot) return prev;
      return {
        ...prev,
        slots: {
          ...prev.slots,
          [slotId]: {
            ...slot,
            lastPlayedAt: Date.now(),
            currency: slot.currency + pending.total,
            lifetimeCurrencyEarned: slot.lifetimeCurrencyEarned + pending.total,
          },
        },
      };
    });
  }, [updateSaveStore]);

  // Mount Three.js FPS engine once in isolated container ref
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new CardboardFpsEngine(mountEl, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onRunEnd: (result) => {
        const slotId = selectedSlotIdRef.current;
        if (!slotId) {
          setRunSummary({ ...result, isNewRecord: false, newBalance: result.earnings.total });
          return;
        }

        const currentSlot = saveStoreRef.current.slots[slotId];
        if (!currentSlot) {
          setRunSummary({ ...result, isNewRecord: false, newBalance: result.earnings.total });
          return;
        }

        const { updated, isNewRecord } = applyRunResultToSave(currentSlot, result);
        updateSaveStore((prev) => ({
          ...prev,
          activeSlotId: slotId,
          slots: {
            ...prev.slots,
            [slotId]: updated,
          },
        }));
        setRunSummary({
          ...result,
          isNewRecord,
          newBalance: updated.currency,
        });
      },
    });

    engine.setSensitivity(settingsRef.current.sensitivity);
    engine.setMuted(settingsRef.current.muted);
    engine.setUnlockedSlots(activeUnlockedSlotsRef.current);
    engine.setLoadout(activeLoadoutRef.current);
    engine.setChallengeConfig(activeChallengeRef.current);
    engine.configureLevel(levelSeedRef.current, levelSizeRef.current);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateSaveStore]);

  // Suspend level WebGL draw loop while the 3D Weapon Workbench is open
  useEffect(() => {
    engineRef.current?.setSuspended(isDesignerOpen);
  }, [isDesignerOpen]);

  // ==================== Title Screen & Save Slot Handlers ====================

  const activateSlot = useCallback(
    (slotId: SaveSlotId, freshSlot?: SaveSlotData) => {
      const base = freshSlot ?? saveStoreRef.current.slots[slotId];
      if (!base) return;

      const targetSlot: SaveSlotData = { ...base, lastPlayedAt: Date.now() };
      updateSaveStore((prev) => ({
        ...prev,
        activeSlotId: slotId,
        slots: {
          ...prev.slots,
          [slotId]: targetSlot,
        },
      }));

      setSelectedSlotId(slotId);
      selectedSlotIdRef.current = slotId;
      setRunSummary(null);
      setIsDesignerOpen(false);
      engineRef.current?.returnToMenu();
      engineRef.current?.setUnlockedSlots(targetSlot.unlockedSlots);
      engineRef.current?.setLoadout(targetSlot.loadout);
      engineRef.current?.setChallengeConfig(targetSlot.challenge);
      setScreen('hub');
    },
    [updateSaveStore]
  );

  const handleContinueSlot = useCallback(
    (slotId: SaveSlotId) => {
      activateSlot(slotId);
    },
    [activateSlot]
  );

  const handleStartNewSlot = useCallback(
    (slotId: SaveSlotId) => {
      const fresh = createNewSaveSlot(slotId);
      activateSlot(slotId, fresh);
    },
    [activateSlot]
  );

  const handleDeleteSlot = useCallback(
    (slotId: SaveSlotId) => {
      updateSaveStore((prev) => {
        const nextSlots = { ...prev.slots, [slotId]: null };
        const nextActive =
          prev.activeSlotId === slotId
            ? getMostRecentSlotId({ version: 1, activeSlotId: null, slots: nextSlots })
            : prev.activeSlotId;
        return {
          ...prev,
          activeSlotId: nextActive,
          slots: nextSlots,
        };
      });
      if (selectedSlotIdRef.current === slotId) {
        setSelectedSlotId(null);
        setScreen('title');
      }
    },
    [updateSaveStore]
  );

  const handleSwitchSave = useCallback(() => {
    creditPendingRunEarnings();
    setRunSummary(null);
    setIsDesignerOpen(false);
    engineRef.current?.returnToMenu();
    setScreen('title');
  }, [creditPendingRunEarnings]);

  // ==================== Workbench & Shop Handlers ====================

  const handleLoadoutChange = useCallback(
    (next: WeaponLoadout) => {
      const slotId = selectedSlotIdRef.current;
      if (!slotId) return;
      updateSaveStore((prev) => {
        const slot = prev.slots[slotId];
        if (!slot) return prev;
        return {
          ...prev,
          slots: {
            ...prev.slots,
            [slotId]: {
              ...slot,
              lastPlayedAt: Date.now(),
              loadout: next,
            },
          },
        };
      });
      engineRef.current?.setLoadout(next);
    },
    [updateSaveStore]
  );

  const handleUnlockPart = useCallback(
    (category: DesignerCategory, partId: string): boolean => {
      const slotId = selectedSlotIdRef.current;
      if (!slotId) return false;
      const current = saveStoreRef.current.slots[slotId];
      if (!current) return false;
      const updated = unlockPartInSave(current, category, partId);
      if (!updated) return false;

      updateSaveStore((prev) => ({
        ...prev,
        slots: {
          ...prev.slots,
          [slotId]: updated,
        },
      }));
      return true;
    },
    [updateSaveStore]
  );

  const handleUnlockSlot = useCallback(
    (weaponSlotId: WeaponId): boolean => {
      const slotId = selectedSlotIdRef.current;
      if (!slotId) return false;
      const current = saveStoreRef.current.slots[slotId];
      if (!current) return false;
      const updated = unlockSlotInSave(current, weaponSlotId);
      if (!updated) return false;

      updateSaveStore((prev) => ({
        ...prev,
        slots: {
          ...prev.slots,
          [slotId]: updated,
        },
      }));
      engineRef.current?.setUnlockedSlots(updated.unlockedSlots);
      return true;
    },
    [updateSaveStore]
  );

  // ==================== Level & Gameplay Handlers ====================

  const handleLevelSizeChange = useCallback((nextSize: LevelSize) => {
    setLevelSize(nextSize);
    levelSizeRef.current = nextSize;
    engineRef.current?.configureLevel(levelSeedRef.current, nextSize);
  }, []);

  const handleLevelSeedChange = useCallback((nextSeed: string) => {
    setLevelSeed(nextSeed);
    levelSeedRef.current = nextSeed;
    if (nextSeed.trim().length > 0) {
      engineRef.current?.configureLevel(nextSeed, levelSizeRef.current);
    }
  }, []);

  const handleRandomizeSeed = useCallback(() => {
    const nextSeed = generateRandomSeed();
    setLevelSeed(nextSeed);
    levelSeedRef.current = nextSeed;
    engineRef.current?.configureLevel(nextSeed, levelSizeRef.current);
  }, []);

  const handleChallengeChange = useCallback(
    (next: MissionChallengeConfig) => {
      const slotId = selectedSlotIdRef.current;
      if (!slotId) return;
      updateSaveStore((prev) => {
        const slot = prev.slots[slotId];
        if (!slot) return prev;
        return {
          ...prev,
          slots: {
            ...prev.slots,
            [slotId]: {
              ...slot,
              lastPlayedAt: Date.now(),
              challenge: next,
            },
          },
        };
      });
      engineRef.current?.setChallengeConfig(next);
    },
    [updateSaveStore]
  );

  const handleStart = useCallback(() => {
    creditPendingRunEarnings();
    const activeSeed = levelSeedRef.current.trim() || generateRandomSeed();
    if (activeSeed !== levelSeedRef.current) {
      setLevelSeed(activeSeed);
      levelSeedRef.current = activeSeed;
    }
    setIsDesignerOpen(false);
    setRunSummary(null);
    engineRef.current?.setSuspended(false);
    engineRef.current?.setUnlockedSlots(activeUnlockedSlotsRef.current);
    engineRef.current?.setLoadout(activeLoadoutRef.current);
    engineRef.current?.startNewGame(
      activeSeed,
      levelSizeRef.current,
      activeChallengeRef.current
    );
  }, [creditPendingRunEarnings]);

  const handleNewRandomLevelStart = useCallback(() => {
    creditPendingRunEarnings();
    const nextSeed = generateRandomSeed();
    setLevelSeed(nextSeed);
    levelSeedRef.current = nextSeed;
    setIsDesignerOpen(false);
    setRunSummary(null);
    engineRef.current?.setSuspended(false);
    engineRef.current?.setUnlockedSlots(activeUnlockedSlotsRef.current);
    engineRef.current?.setLoadout(activeLoadoutRef.current);
    engineRef.current?.startNewGame(
      nextSeed,
      levelSizeRef.current,
      activeChallengeRef.current
    );
  }, [creditPendingRunEarnings]);

  const handleOpenDesigner = useCallback(() => {
    creditPendingRunEarnings();
    setRunSummary(null);
    engineRef.current?.returnToMenu();
    setIsDesignerOpen(true);
  }, [creditPendingRunEarnings]);

  const handleCloseDesigner = useCallback(() => {
    setIsDesignerOpen(false);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleMainMenu = useCallback(() => {
    creditPendingRunEarnings();
    setRunSummary(null);
    engineRef.current?.returnToMenu();
  }, [creditPendingRunEarnings]);

  const handleSensitivityChange = useCallback((value: number) => {
    engineRef.current?.setSensitivity(value);
    setSettings((prev) => {
      const next = { ...prev, sensitivity: value };
      saveGlobalSettings(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const nextMuted = !prev.muted;
      engineRef.current?.setMuted(nextMuted);
      const next = { ...prev, muted: nextMuted };
      saveGlobalSettings(next);
      return next;
    });
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#1A140F]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        className="w-full h-full"
        aria-label="KartonKampf 3D-Level"
      />

      {/* Pre-Menu Title Screen: Fortfahren / Neues Spiel + 3 Notebook Save Slots */}
      {screen === 'title' && !isDesignerOpen && (
        <TitleScreenOverlay
          saveStore={saveStore}
          onContinue={handleContinueSlot}
          onLoadSlot={handleContinueSlot}
          onStartNewSlot={handleStartNewSlot}
          onDeleteSlot={handleDeleteSlot}
        />
      )}

      {/* Active gameplay HUD */}
      {screen === 'hub' && activeSaveSlot && !isDesignerOpen && (
        <HudOverlay
          hud={hud}
          bestScore={activeSaveSlot.stats.bestScore}
          baseCurrency={activeSaveSlot.currency}
          onPause={handlePause}
        />
      )}

      {/* Mission Hub / Pause / Victory / Game Over overlays */}
      {screen === 'hub' && activeSaveSlot && !isDesignerOpen && (
        <MenuOverlays
          phase={hud.phase}
          saveSlot={activeSaveSlot}
          settings={settings}
          weaponSpecs={computedWeaponSpecs}
          levelSeed={levelSeed}
          levelSize={levelSize}
          challenge={activeChallenge}
          webglLost={hud.webglLost}
          runSummary={runSummary}
          onLevelSizeChange={handleLevelSizeChange}
          onLevelSeedChange={handleLevelSeedChange}
          onRandomizeSeed={handleRandomizeSeed}
          onChallengeChange={handleChallengeChange}
          onStart={handleStart}
          onNewRandomLevelStart={handleNewRandomLevelStart}
          onOpenDesigner={handleOpenDesigner}
          onSwitchSave={handleSwitchSave}
          onResume={handleResume}
          onRestart={handleStart}
          onMainMenu={handleMainMenu}
          onSensitivityChange={handleSensitivityChange}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Interactive 3D Modular Weapon Designer + Integrated Papp-Taler Shop */}
      {screen === 'hub' && activeSaveSlot && isDesignerOpen && (
        <WeaponDesignerOverlay
          saveSlot={activeSaveSlot}
          muted={settings.muted}
          onChangeLoadout={handleLoadoutChange}
          onUnlockPart={handleUnlockPart}
          onUnlockSlot={handleUnlockSlot}
          onClose={handleCloseDesigner}
          onStartGame={handleStart}
        />
      )}
    </main>
  );
}
