import React, { useMemo } from 'react';
import { CardinalDir, isFinaleArchetype, MiniMapRoom, MiniMapSnapshot } from '../game/types';
import { TapeStrip } from './CraftPaperUI';

interface CraftMiniMapProps {
  miniMap: MiniMapSnapshot;
  seed: string;
}

const DIR_OFFSET: Record<CardinalDir, { dx: number; dz: number }> = {
  N: { dx: 0, dz: -1 },
  S: { dx: 0, dz: 1 },
  E: { dx: 1, dz: 0 },
  W: { dx: -1, dz: 0 },
};

const CELL_PX = 24;
const ROOM_W = 15;
const ROOM_H = 15;
const SIDE_W = 12;
const SIDE_H = 12;

export const CraftMiniMap: React.FC<CraftMiniMapProps> = ({ miniMap, seed }) => {
  const { visibleRooms, corridorLines, visibleGates, viewBox } = useMemo(() => {
    const byKey = new Map<string, MiniMapRoom>();
    for (const r of miniMap.rooms) {
      byKey.set(`${r.gx},${r.gz}`, r);
    }

    // Show visited rooms + immediately adjacent rooms connected via doorway
    const shownSet = new Set<number>();
    for (const r of miniMap.rooms) {
      if (r.visited) {
        shownSet.add(r.id);
        for (const dir of r.connections) {
          const d = DIR_OFFSET[dir];
          const nb = byKey.get(`${r.gx + d.dx},${r.gz + d.dz}`);
          if (nb) shownSet.add(nb.id);
        }
      }
    }

    const shownRooms = miniMap.rooms.filter((r) => shownSet.has(r.id));
    if (shownRooms.length === 0) {
      return {
        visibleRooms: [] as MiniMapRoom[],
        corridorLines: [] as Array<{ key: string; x1: number; y1: number; x2: number; y2: number; dashed: boolean }>,
        visibleGates: [] as Array<{ key: string; x1: number; y1: number; x2: number; y2: number; isOpen: boolean }>,
        viewBox: '-48 -48 96 96',
      };
    }

    // Unique corridor connectors between shown rooms where at least one end is visited
    const lines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; dashed: boolean }> = [];
    const seenEdges = new Set<string>();
    for (const r of shownRooms) {
      for (const dir of r.connections) {
        const d = DIR_OFFSET[dir];
        const nb = byKey.get(`${r.gx + d.dx},${r.gz + d.dz}`);
        if (!nb || !shownSet.has(nb.id)) continue;
        if (!r.visited && !nb.visited) continue;
        const lo = Math.min(r.id, nb.id);
        const hi = Math.max(r.id, nb.id);
        const edgeKey = `${lo}-${hi}`;
        if (seenEdges.has(edgeKey)) continue;
        seenEdges.add(edgeKey);
        lines.push({
          key: edgeKey,
          x1: r.gx * CELL_PX,
          y1: r.gz * CELL_PX,
          x2: nb.gx * CELL_PX,
          y2: nb.gz * CELL_PX,
          dashed: !r.visited || !nb.visited,
        });
      }
    }

    // Visible gates (attached to any visited room)
    const gatesOut: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; isOpen: boolean }> = [];
    for (let i = 0; i < miniMap.gates.length; i++) {
      const g = miniMap.gates[i];
      const host = byKey.get(`${g.gx},${g.gz}`);
      if (!host || !host.visited) continue;
      const d = DIR_OFFSET[g.dir];
      const mx = (g.gx + d.dx * 0.5) * CELL_PX;
      const my = (g.gz + d.dz * 0.5) * CELL_PX;
      const isNS = g.dir === 'N' || g.dir === 'S';
      const halfBar = 4.4;
      gatesOut.push({
        key: `gate-${i}`,
        x1: isNS ? mx - halfBar : mx,
        y1: isNS ? my : my - halfBar,
        x2: isNS ? mx + halfBar : mx,
        y2: isNS ? my : my + halfBar,
        isOpen: g.isOpen,
      });
    }

    // Compute balanced square viewBox covering all shown rooms + player
    let minX = miniMap.playerGridX * CELL_PX;
    let maxX = miniMap.playerGridX * CELL_PX;
    let minY = miniMap.playerGridZ * CELL_PX;
    let maxY = miniMap.playerGridZ * CELL_PX;

    for (const r of shownRooms) {
      const rx = r.gx * CELL_PX;
      const ry = r.gz * CELL_PX;
      minX = Math.min(minX, rx);
      maxX = Math.max(maxX, rx);
      minY = Math.min(minY, ry);
      maxY = Math.max(maxY, ry);
    }

    const pad = 18;
    const rawW = maxX - minX + pad * 2;
    const rawH = maxY - minY + pad * 2;
    const span = Math.max(rawW, rawH, CELL_PX * 3.4);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    return {
      visibleRooms: shownRooms,
      corridorLines: lines,
      visibleGates: gatesOut,
      viewBox: `${(cx - span / 2).toFixed(1)} ${(cy - span / 2).toFixed(1)} ${span.toFixed(1)} ${span.toFixed(1)}`,
    };
  }, [miniMap]);

  const playerX = miniMap.playerGridX * CELL_PX;
  const playerY = miniMap.playerGridZ * CELL_PX;
  const playerRotDeg = (-miniMap.playerYaw * 180) / Math.PI;

  return (
    <div
      className="relative diy-grid-paper rounded-xs p-2 w-[148px]"
      style={{ transform: 'rotate(-0.8deg)' }}
    >
      <TapeStrip className="absolute -top-2.5 right-3 w-14 h-3.5" rotate={6} tone="kraft" />

      <div className="flex items-center justify-between text-[10px] font-bold text-[#3E3024] mb-1 leading-none">
        <span className="font-display text-sm font-bold text-[#231A13] leading-none">Bauplan</span>
        <span className="font-mono-nums text-[9px] text-[#6B5642] truncate max-w-[78px]">
          {seed}
        </span>
      </div>

      <div className="relative w-[130px] h-[116px] border border-dashed border-[#5E4A39]/55 bg-[#F7F1E2]/70 rounded-[1px] overflow-hidden">
        {/* Tiny compass N indicator */}
        <span className="absolute top-0.5 right-1 font-mono-nums text-[8px] font-bold text-[#7A634E] leading-none">
          N
        </span>

        <svg
          viewBox={viewBox}
          className="w-full h-full block"
          aria-label="Handgezeichneter Level-Bauplan"
        >
          {/* Doorway corridor links */}
          {corridorLines.map((line) => (
            <line
              key={line.key}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#4A3A2B"
              strokeWidth={line.dashed ? 2.6 : 4.2}
              strokeDasharray={line.dashed ? '2.2 2.2' : undefined}
              strokeLinecap="round"
              opacity={line.dashed ? 0.55 : 0.85}
            />
          ))}

          {/* Room squares */}
          {visibleRooms.map((r) => {
            const w = r.isSideRoom ? SIDE_W : ROOM_W;
            const h = r.isSideRoom ? SIDE_H : ROOM_H;
            const x = r.gx * CELL_PX - w / 2;
            const y = r.gz * CELL_PX - h / 2;

            let fill = '#EFE6D2';
            let stroke = '#3A2B1F';
            let strokeWidth = 1.3;

            if (!r.visited) {
              fill = 'rgba(246, 239, 224, 0.45)';
              stroke = '#7D6854';
              strokeWidth = 1.0;
            } else if (r.isCurrent) {
              fill = '#F5CF72';
              stroke = '#1E150E';
              strokeWidth = 1.9;
            } else if (isFinaleArchetype(r.archetype)) {
              fill = miniMap.goalUnlocked ? '#B9DFC8' : '#F3C7B8';
              stroke = '#8C201B';
              strokeWidth = 1.5;
            } else if (r.cleared) {
              fill = '#CFE4D5';
              stroke = '#286B53';
              strokeWidth = 1.25;
            } else if (r.isSideRoom) {
              fill = '#F7E7B8';
              stroke = '#7C5821';
              strokeWidth = 1.2;
            }

            return (
              <g key={r.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={1.5}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={!r.visited ? '2.2 1.8' : undefined}
                />

                {/* Side supply room '+' marker */}
                {r.visited && r.isSideRoom && (
                  <g stroke="#286B53" strokeWidth={1.6} strokeLinecap="round">
                    <line x1={r.gx * CELL_PX - 2.6} y1={r.gz * CELL_PX} x2={r.gx * CELL_PX + 2.6} y2={r.gz * CELL_PX} />
                    <line x1={r.gx * CELL_PX} y1={r.gz * CELL_PX - 2.6} x2={r.gx * CELL_PX} y2={r.gz * CELL_PX + 2.6} />
                  </g>
                )}

                {/* Finale target diamond marker */}
                {r.visited && isFinaleArchetype(r.archetype) && (
                  <polygon
                    points={`${r.gx * CELL_PX},${r.gz * CELL_PX - 3.6} ${r.gx * CELL_PX + 3.6},${r.gz * CELL_PX} ${r.gx * CELL_PX},${r.gz * CELL_PX + 3.6} ${r.gx * CELL_PX - 3.6},${r.gz * CELL_PX}`}
                    fill={miniMap.goalUnlocked ? '#286B53' : '#B82924'}
                  />
                )}

                {/* Unvisited adjacent hint dot */}
                {!r.visited && (
                  <circle
                    cx={r.gx * CELL_PX}
                    cy={r.gz * CELL_PX}
                    r={1.3}
                    fill="#7D6854"
                    opacity={0.75}
                  />
                )}
              </g>
            );
          })}

          {/* Sliding blast gates (red = locked, green = open) */}
          {visibleGates.map((g) => (
            <line
              key={g.key}
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke={g.isOpen ? '#286B53' : '#B82924'}
              strokeWidth={g.isOpen ? 1.5 : 2.6}
              strokeLinecap="round"
            />
          ))}

          {/* Live Player Directional Ink Arrow */}
          <g transform={`translate(${playerX.toFixed(2)}, ${playerY.toFixed(2)}) rotate(${playerRotDeg.toFixed(1)})`}>
            <polygon
              points="0,-5.4 3.7,4.1 0,2.1 -3.7,4.1"
              fill="#B82924"
              stroke="#1E150E"
              strokeWidth="1.05"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>
    </div>
  );
};
