import React, { useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Coins,
  Play,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  countUnlockedUpgrades,
  findFirstEmptySlotId,
  getMostRecentSlotId,
  SAVE_SLOT_IDS,
  SaveSlotId,
  SaveStore,
} from '../game/progression';
import {
  CoffeeStain,
  HandUnderline,
  InkSmudge,
  Paperclip,
  RubberStamp,
  TapeStrip,
} from './CraftPaperUI';

interface TitleScreenOverlayProps {
  saveStore: SaveStore;
  onContinue: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onStartNewSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
}

type TitleTabId = 'saves' | 'about';

function formatLastPlayed(ts: number): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const TitleScreenOverlay: React.FC<TitleScreenOverlayProps> = ({
  saveStore,
  onContinue,
  onLoadSlot,
  onStartNewSlot,
  onDeleteSlot,
}) => {
  const [activeTab, setActiveTab] = useState<TitleTabId>('saves');
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<SaveSlotId | null>(null);
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<SaveSlotId | null>(null);
  const [slotPickHint, setSlotPickHint] = useState<string>('');

  const continueSlotId =
    saveStore.activeSlotId && saveStore.slots[saveStore.activeSlotId]
      ? saveStore.activeSlotId
      : getMostRecentSlotId(saveStore);
  const continueSlot = continueSlotId ? saveStore.slots[continueSlotId] : null;
  const firstEmptySlot = findFirstEmptySlotId(saveStore);
  const usedSlotsCount = SAVE_SLOT_IDS.filter((id) => saveStore.slots[id] !== null).length;

  const handlePrimaryNewGame = () => {
    setConfirmDeleteSlot(null);
    if (firstEmptySlot !== null) {
      setSlotPickHint('');
      onStartNewSlot(firstEmptySlot);
      return;
    }
    setActiveTab('saves');
    setSlotPickHint(
      'Alle 3 Plätze sind belegt — wähle rechts einen Spielstand zum Überschreiben oder Löschen.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      style={{ backgroundColor: 'rgba(24, 18, 13, 0.48)' }}
    >
      <div className="relative my-auto w-full max-w-5xl grid grid-cols-1 md:grid-cols-[276px_1fr] gap-4 sm:gap-5 items-stretch">
        {/* ==================== LEFT RAIL: CLASSIC GAME START MENU ==================== */}
        <aside className="relative diy-cardboard rounded-xs p-5 flex flex-col justify-between gap-5">
          <TapeStrip className="absolute -top-3 left-7 w-24 h-6" rotate={-5} tone="cream" />

          <div>
            <div className="pb-4 border-b border-dashed border-[#4A3521]/45">
              <p className="text-xs font-bold text-[#5C442E]">Bastel-Werkstatt · 3D-Shooter</p>
              <h1 className="font-display text-5xl font-bold tracking-tight text-[#1F160F] leading-none mt-1">
                KartonKampf
              </h1>
              <HandUnderline className="w-44 h-2.5 mt-0.5" color="#B82924" />
            </div>

            {/* Primary Start / Continue Action */}
            <div className="pt-4 space-y-2">
              {continueSlot && continueSlotId ? (
                <>
                  <button
                    type="button"
                    onClick={() => onContinue(continueSlotId)}
                    className="diy-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-3 font-display text-2xl font-bold leading-none rounded-xs cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B82924]"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span>Fortfahren</span>
                  </button>
                  <p className="text-[11px] font-bold text-[#4A3521] text-center font-mono-nums">
                    Spielstand {continueSlotId} · {continueSlot.currency.toLocaleString('de-DE')}{' '}
                    Taler
                  </p>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handlePrimaryNewGame}
                  className="diy-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-3 font-display text-2xl font-bold leading-none rounded-xs cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B82924]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>Neues Spiel</span>
                </button>
              )}
            </div>

            {/* Left Navigation List */}
            <nav aria-label="Startmenü" className="mt-5 space-y-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('saves')}
                aria-current={activeTab === 'saves' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xs text-left cursor-pointer transition-colors whitespace-nowrap ${
                  activeTab === 'saves'
                    ? 'bg-[#F7F0E2] text-[#1F160F] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                    : 'bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <BookOpen
                    className={`w-4 h-4 ${
                      activeTab === 'saves' ? 'text-[#B82924]' : 'text-[#5C442E]'
                    }`}
                  />
                  <span className="text-sm font-bold">Spielstände</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono-nums text-[11px] font-bold text-[#5A442C]">
                    {usedSlotsCount}/3
                  </span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </button>

              {continueSlot && (
                <button
                  type="button"
                  onClick={handlePrimaryNewGame}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xs text-left cursor-pointer transition-colors whitespace-nowrap bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE] hover:border-[#5E4A39]/55"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Plus className="w-4 h-4 text-[#8C201B]" />
                    <span className="text-sm font-bold">Neues Spiel</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#7A6147]/70" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('about')}
                aria-current={activeTab === 'about' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xs text-left cursor-pointer transition-colors whitespace-nowrap ${
                  activeTab === 'about'
                    ? 'bg-[#F7F0E2] text-[#1F160F] border-[1.5px] border-[#231A13] shadow-[2px_2px_0_#231A13]'
                    : 'bg-[#EBD4AD]/65 text-[#352619] border border-transparent hover:bg-[#F5E7CE]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Wrench
                    className={`w-4 h-4 ${
                      activeTab === 'about' ? 'text-[#B82924]' : 'text-[#5C442E]'
                    }`}
                  />
                  <span className="text-sm font-bold">Über das Spiel</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </nav>
          </div>

          <div className="pt-4 border-t border-dashed border-[#4A3521]/45 flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#5A442C]">Lokal gespeichert</span>
            <RubberStamp label="NOTIZBUCH" tone="amber" rotate={3} size="sm" />
          </div>
        </aside>

        {/* ==================== RIGHT DETAIL PANE: SAVE SLOTS OR BRIEFING ==================== */}
        <section className="relative diy-ruled-paper rounded-xs px-6 sm:px-8 py-6 sm:py-7 md:min-h-[490px] flex flex-col justify-between">
          <TapeStrip className="absolute -top-3.5 right-10 w-28 h-7" rotate={5} tone="yellow" />
          <CoffeeStain
            className="absolute -bottom-3 right-5"
            size={128}
            rotate={16}
            opacity={0.16}
          />
          <InkSmudge className="absolute bottom-14 left-5" opacity={0.08} />

          {activeTab === 'saves' ? (
            <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-4 flex-1">
              <div className="pb-4 border-b border-dashed border-[#5E4A39]/45">
                <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                  Notizbuch-Spielstände
                </h2>
                <HandUnderline className="w-48 h-2.5 mt-1" color="#B82924" />
                <p className="mt-2 text-sm text-[#4A3B2F]">
                  Jeder Spielstand sichert eigene Papp-Taler, Waffen-Upgrades und Rekorde.
                </p>
              </div>

              {slotPickHint && (
                <div className="diy-sticky px-3.5 py-2 rounded-xs text-xs font-bold text-[#231A13]">
                  {slotPickHint}
                </div>
              )}

              <div className="space-y-3">
                {SAVE_SLOT_IDS.map((slotId) => {
                  const slot = saveStore.slots[slotId];
                  const isMostRecent = continueSlotId === slotId && slot !== null;
                  const isDeleting = confirmDeleteSlot === slotId;
                  const isOverwriting = confirmOverwriteSlot === slotId;
                  const progress = slot ? countUnlockedUpgrades(slot) : null;

                  return (
                    <div
                      key={slotId}
                      className={`relative rounded-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        slot
                          ? 'diy-paper'
                          : 'bg-[#EFE6D2]/80 border border-dashed border-[#6E5944]'
                      }`}
                    >
                      {isMostRecent && (
                        <Paperclip className="hidden sm:block absolute -top-4 left-4" rotate={-8} />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-display text-2xl font-bold text-[#231A13] leading-none">
                            Spielstand {slotId}
                          </span>
                          <span aria-hidden="true" className="text-[#8A7560]">
                            ·
                          </span>
                          {isMostRecent ? (
                            <span className="text-xs font-bold text-[#286B53]">Zuletzt aktiv</span>
                          ) : slot ? (
                            <span className="font-mono-nums text-xs text-[#6B5642]">
                              {formatLastPlayed(slot.lastPlayedAt)}
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-[#7A6652]">Freier Platz</span>
                          )}
                        </div>

                        {slot && progress ? (
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#4A3B2F]">
                            <span className="font-mono-nums text-[#8A4D06] inline-flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5" />
                              {slot.currency.toLocaleString('de-DE')} Taler
                            </span>
                            <span aria-hidden="true" className="text-[#8A7560]">
                              ·
                            </span>
                            <span className="font-mono-nums">
                              {progress.unlocked}/{progress.total} Upgrades
                            </span>
                            <span aria-hidden="true" className="text-[#8A7560]">
                              ·
                            </span>
                            <span className="font-mono-nums">
                              {slot.unlockedSlots.length}/3 Slots
                            </span>
                            <span aria-hidden="true" className="text-[#8A7560]">
                              ·
                            </span>
                            <span className="font-mono-nums">
                              Rekord {slot.stats.bestScore.toLocaleString('de-DE')} ({slot.stats.victories}{' '}
                              Siege)
                            </span>
                          </div>
                        ) : (
                          <p className="mt-1.5 text-xs text-[#5A4837]">
                            Startet frisch mit Standard-Kartonblaster, Waffenslot 1 und 0 Talern.
                          </p>
                        )}
                      </div>

                      {/* Slot Controls */}
                      <div className="shrink-0 flex items-center gap-2">
                        {slot ? (
                          isDeleting ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#8C201B]">Löschen?</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteSlot(null);
                                  onDeleteSlot(slotId);
                                }}
                                className="diy-btn-danger px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                              >
                                Ja
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlot(null)}
                                className="diy-btn-secondary px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                              >
                                Abbrechen
                              </button>
                            </div>
                          ) : isOverwriting ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[#8C201B]">
                                Überschreiben?
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmOverwriteSlot(null);
                                  setSlotPickHint('');
                                  onStartNewSlot(slotId);
                                }}
                                className="diy-btn-danger px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                              >
                                Ja
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmOverwriteSlot(null)}
                                className="diy-btn-secondary px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                              >
                                Abbrechen
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onLoadSlot(slotId)}
                                className="diy-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>{isMostRecent ? 'Fortfahren' : 'Laden'}</span>
                              </button>
                              {slotPickHint && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteSlot(null);
                                    setConfirmOverwriteSlot(slotId);
                                  }}
                                  className="diy-btn-secondary px-3 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                                >
                                  Neu
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmOverwriteSlot(null);
                                  setConfirmDeleteSlot(slotId);
                                }}
                                className="diy-btn-secondary p-2 rounded-xs cursor-pointer text-[#7A2A24] hover:text-[#B82924]"
                                title={`Spielstand ${slotId} löschen`}
                                aria-label={`Spielstand ${slotId} löschen`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSlotPickHint('');
                              onStartNewSlot(slotId);
                            }}
                            className="diy-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xs cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#286B53]" />
                            <span>Neu anlegen</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="relative z-10 pl-3 sm:pl-4 flex flex-col gap-5 flex-1">
              <div className="pb-4 border-b border-dashed border-[#5E4A39]/45">
                <h2 className="font-display text-4xl font-bold text-[#231A13] leading-none">
                  Willkommen in der Werkstatt
                </h2>
                <HandUnderline className="w-56 h-2.5 mt-1" color="#B82924" />
              </div>

              <div className="space-y-4 text-sm text-[#3E3024] leading-relaxed max-w-xl">
                <p>
                  <strong>KartonKampf</strong> ist ein taktischer 3D-Shooter in einer handgeklebten
                  Papp- und Bastel-Werkstatt. Jeder Bauplan generiert verzweigte Sektoren mit
                  Nebenräumen, zerstörbaren Karton-Deckungen und einem mehrphasigen Endboss.
                </p>
                <p>
                  Sammle <strong>Papp-Taler</strong> von besiegten Papp-Gegnern und gesicherten
                  Räumen, um in der 3D-Waffen-Werkbank neue Läufe, Visiere, Magazine, Finishes und
                  weitere Waffenslots freizuschalten.
                </p>
                <p>
                  Schleiche dich geduckt an Patrouillen vorbei, achte auf das Verdachts-Symbol über
                  Gegnern und kombiniere Gefahrenstufen mit Risiko-Modifikatoren für noch höhere
                  Belohnungen.
                </p>
              </div>

              <div className="mt-auto pt-4 border-t border-dashed border-[#5E4A39]/40">
                <button
                  type="button"
                  onClick={() => setActiveTab('saves')}
                  className="diy-btn-secondary px-4 py-2 text-xs font-bold rounded-xs cursor-pointer"
                >
                  Zurück zu den Spielständen
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
