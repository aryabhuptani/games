import React, { useMemo } from 'react';
import { TileSVG, PrisonerCandleSVG } from './TileArt.jsx';
import { getTileTooltip } from '../utils/tileInfo.js';

const DIRGE_BASE = [
  [0, 1], [0, 2],
  [1, 0], [1, 1], [1, 2], [1, 3],
  [2, 0], [2, 1], [2, 2]
];

export function getRotatedDirgeCellsClient(rot) {
  let cells = DIRGE_BASE.map(([r, c]) => [r, c]);
  const times = ((rot % 4) + 4) % 4;
  for (let i = 0; i < times; i++) {
    cells = cells.map(([r, c]) => [c, -r]);
  }
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells.map(([r, c]) => [r - minR, c - minC]);
}

export function Board({
  gameState,
  canAct,
  pingMode,
  pings,
  selectedCell,
  previewRot,
  hoverCell,
  onHoverCell,
  onCellClick,
  onCellDoubleClick,
  onPingCell
}) {
  const { boardSize, board, prisoners, illuminated, dangerCells, subphase, pending, legalActions } = gameState;

  const litSet = useMemo(() => new Set(illuminated || []), [illuminated]);
  const dangerSet = useMemo(() => {
    const s = new Set();
    for (const d of dangerCells || []) s.add(`${d.row},${d.col}`);
    return s;
  }, [dangerCells]);

  // Compute Dirge placement preview cells when in place_dirge subphase
  const dirgePreviewSet = useMemo(() => {
    if (subphase !== 'place_dirge' || !canAct || !hoverCell) return new Set();
    const rel = getRotatedDirgeCellsClient(previewRot);
    // Anchor top-left near hover cell, shifted so hover is roughly centered
    const anchorR = hoverCell.row - 1;
    const anchorC = hoverCell.col - 1;
    const abs = rel.map(([dr, dc]) => [anchorR + dr, anchorC + dc]);
    const inBounds = abs.every(([r, c]) => r >= 0 && r < boardSize && c >= 0 && c < boardSize);
    const coversOmen = abs.some(([r, c]) => r === pending?.omenRow && c === pending?.omenCol);
    if (!inBounds || !coversOmen) return new Set();
    return new Set(abs.map(([r, c]) => `${r},${c}`));
  }, [subphase, canAct, hoverCell, previewRot, boardSize, pending]);

  // Check if any prisoner is falling along a row or col to highlight border coordinate
  const fallingRows = new Set();
  const fallingCols = new Set();
  for (const pr of prisoners) {
    if (pr.falling) {
      if (pr.fallAxis === 'row') fallingRows.add(pr.fallLine);
      if (pr.fallAxis === 'col') fallingCols.add(pr.fallLine);
    }
  }

  const colLetters = Array.from({ length: boardSize }, (_, i) => String.fromCharCode(65 + i));
  const rowNums = Array.from({ length: boardSize }, (_, i) => i + 1);

  // Determine cell interactivity & ghost tile preview
  const getCellMeta = (r, c) => {
    const key = `${r},${c}`;
    const tile = board[r][c];
    const meta = {
      interactive: false,
      cls: '',
      hint: null,
      ghostTile: null
    };

    if (!canAct) return meta;

    if (subphase === 'place_start') {
      if (!tile) {
        meta.interactive = true;
        meta.cls = 'target-start';
        const isSel = selectedCell && selectedCell.row === r && selectedCell.col === c;
        const isHov = !selectedCell && hoverCell && hoverCell.row === r && hoverCell.col === c;
        if (isSel) meta.cls += ' target-selected';
        if (isSel || isHov) {
          meta.ghostTile = { id: 'ghost_start', type: 'start', rot: previewRot, crumbling: true };
        }
      }
      return meta;
    }

    if (subphase === 'place_drawn' && pending?.validTargets) {
      const target = pending.validTargets.find((t) => t.row === r && t.col === c);
      if (target) {
        meta.interactive = true;
        meta.cls = 'target-place';
        const isSel = selectedCell && selectedCell.row === r && selectedCell.col === c;
        const isHov = !selectedCell && hoverCell && hoverCell.row === r && hoverCell.col === c;
        if (isSel) meta.cls += ' target-selected';
        if (isSel || isHov) {
          const ghost = { ...pending.tile, rot: previewRot };
          if (ghost.type === 'keeper') ghost.facing = target.requiredExit;
          meta.ghostTile = ghost;
        }
        meta.hint = isSel ? 'Confirm' : 'Place';
      }
      return meta;
    }

    if (subphase === 'choose_action' && legalActions) {
      const mv = legalActions.moves.find((m) => m.row === r && m.col === c);
      if (mv) {
        meta.interactive = true;
        meta.cls = 'target-move';
        meta.hint = mv.isKeeperRear ? 'Claim Key' : 'Move';
        return meta;
      }
      const ch = legalActions.charges.find((m) => m.row === r && m.col === c);
      if (ch) {
        meta.interactive = true;
        meta.cls = 'target-charge';
        meta.hint = 'Charge (1N)';
        return meta;
      }
      const pj = legalActions.pitJumps.find((m) => m.row === r && m.col === c);
      if (pj) {
        meta.interactive = true;
        meta.cls = 'target-pit';
        meta.hint = 'Leap Pit';
        return meta;
      }
      const lo = legalActions.lightsOutMoves.find((m) => m.row === r && m.col === c);
      if (lo) {
        meta.interactive = true;
        meta.cls = 'target-place';
        meta.hint = 'Step Blind';
        return meta;
      }
      return meta;
    }

    if (subphase === 'lights_out_move' && pending) {
      if (pending.targetRow === r && pending.targetCol === c) {
        meta.interactive = true;
        meta.cls = 'target-place target-selected';
        const ghost = { ...pending.tile, rot: previewRot };
        if (ghost.type === 'keeper') ghost.facing = pending.requiredExit;
        meta.ghostTile = ghost;
        meta.hint = 'Confirm';
      }
      return meta;
    }

    if (subphase === 'fall_land' && pending) {
      if (!pending.chosenSpace) {
        if (pending.validSpaces.some((s) => s.row === r && s.col === c)) {
          meta.interactive = true;
          meta.cls = 'target-pit';
          meta.hint = 'Land Here';
        }
      } else if (pending.chosenSpace.row === r && pending.chosenSpace.col === c && pending.drawnTile) {
        meta.interactive = true;
        meta.cls = 'target-place target-selected';
        meta.ghostTile = { ...pending.drawnTile, rot: previewRot };
        meta.hint = 'Confirm';
      }
      return meta;
    }

    if (subphase === 'scramble' && pending) {
      if (!pending.chosenOption) {
        const opt = pending.options.find((o) => o.row === r && o.col === c);
        if (opt) {
          meta.interactive = true;
          meta.cls = 'target-move';
          meta.hint = opt.isEmpty ? 'Draw & Scramble' : 'Scramble';
        }
      } else if (pending.chosenOption.row === r && pending.chosenOption.col === c && pending.drawnTile) {
        meta.interactive = true;
        meta.cls = 'target-place target-selected';
        meta.ghostTile = { ...pending.drawnTile, rot: previewRot };
        meta.hint = 'Confirm';
      }
      return meta;
    }

    if (subphase === 'stay_monster_swap' && pending) {
      if (pending.swapTargets.some((t) => t.row === r && t.col === c)) {
        meta.interactive = true;
        meta.cls = 'target-charge';
        meta.hint = 'Swap Monster';
      }
      return meta;
    }

    if (subphase === 'final_flicker_discard') {
      if (tile) {
        meta.interactive = true;
        meta.cls = 'target-danger-remove';
        meta.hint = 'Extinguish';
      }
      return meta;
    }

    if (subphase === 'place_dirge') {
      meta.interactive = true;
      if (dirgePreviewSet.has(key)) {
        meta.cls = 'dirge-preview';
      }
      return meta;
    }

    return meta;
  };

  return (
    <div className="board-frame">
      {/* Top & Bottom wrap-around column coordinates */}
      <div className="coord-labels-top" style={{ gridTemplateColumns: `repeat(${boardSize}, 1fr)` }}>
        {colLetters.map((l, idx) => (
          <div key={l} className={`coord-label ${fallingCols.has(idx) ? 'fall-active' : ''}`}>
            {l}
          </div>
        ))}
      </div>
      <div className="coord-labels-bottom" style={{ gridTemplateColumns: `repeat(${boardSize}, 1fr)` }}>
        {colLetters.map((l, idx) => (
          <div key={l} className={`coord-label ${fallingCols.has(idx) ? 'fall-active' : ''}`}>
            {l}
          </div>
        ))}
      </div>

      {/* Left & Right wrap-around row coordinates */}
      <div className="coord-labels-left" style={{ gridTemplateRows: `repeat(${boardSize}, 1fr)` }}>
        {rowNums.map((n, idx) => (
          <div key={n} className={`coord-label ${fallingRows.has(idx) ? 'fall-active' : ''}`}>
            {n}
          </div>
        ))}
      </div>
      <div className="coord-labels-right" style={{ gridTemplateRows: `repeat(${boardSize}, 1fr)` }}>
        {rowNums.map((n, idx) => (
          <div key={n} className={`coord-label ${fallingRows.has(idx) ? 'fall-active' : ''}`}>
            {n}
          </div>
        ))}
      </div>

      {/* Labyrinth Grid */}
      <div
        id="labyrinth-board"
        className="labyrinth-grid"
        style={{
          gridTemplateColumns: `repeat(${boardSize}, 1fr)`,
          gridTemplateRows: `repeat(${boardSize}, 1fr)`
        }}
        onMouseLeave={() => onHoverCell(null)}
      >
        {board.map((rowArr, r) =>
          rowArr.map((tile, c) => {
            const key = `${r},${c}`;
            const cellPrisoners = prisoners.filter((pr) => !pr.falling && pr.row === r && pr.col === c);
            const hasLitPrisoner = cellPrisoners.some((pr) => !pr.lightsOut);
            const isLit = litSet.has(key);
            const isDanger = dangerSet.has(key);
            const cellPings = pings.filter((pg) => pg.row === r && pg.col === c);
            const meta = getCellMeta(r, c);

            return (
              <div
                key={key}
                data-cell={`${r}-${c}`}
                className={[
                  'board-cell',
                  !tile ? 'is-empty' : '',
                  isLit ? 'is-illuminated' : '',
                  meta.interactive || pingMode ? 'interactive' : '',
                  meta.cls
                ].join(' ')}
                onMouseEnter={() => onHoverCell({ row: r, col: c })}
                onClick={() => {
                  if (pingMode) {
                    onPingCell(r, c);
                  } else if (meta.interactive) {
                    onCellClick(r, c);
                  }
                }}
                onDoubleClick={() => {
                  if (!pingMode && meta.interactive) {
                    onCellDoubleClick(r, c);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onPingCell(r, c);
                }}
              >
                {tile && (
                  <div className="tile-svg-wrap" key={tile.id}>
                    <TileSVG tile={tile} />
                  </div>
                )}

                {meta.ghostTile && (
                  <div className="tile-ghost-wrap">
                    <TileSVG tile={meta.ghostTile} />
                  </div>
                )}

                {hasLitPrisoner && <div className="cell-candlelight-halo" />}
                {isDanger && tile && <div className="cell-danger-tint" />}

                {cellPrisoners.length > 0 && (
                  <div className={`cell-prisoners ${cellPrisoners.length > 1 ? 'multi' : ''}`}>
                    {cellPrisoners.map((pr) => (
                      <PrisonerCandleSVG key={pr.id} prisoner={pr} />
                    ))}
                  </div>
                )}

                {meta.hint && (
                  <span
                    className={`cell-hint-tag ${
                      meta.cls.includes('charge') ? 'charge' : meta.cls.includes('pit') ? 'pit' : ''
                    }`}
                  >
                    {meta.hint}
                  </span>
                )}

                {cellPings.map((pg) => (
                  <div key={pg.id} className="cell-ping-ring" title={`Ping from ${pg.playerName}`} />
                ))}
              </div>
            );
          })
        )}

        {/* Non-blocking on-hover tooltip for occupied tiles & monsters */}
        {(() => {
          if (!hoverCell) return null;
          const hoveredTile = board[hoverCell.row]?.[hoverCell.col];
          if (!hoveredTile) return null;
          const info = getTileTooltip(hoveredTile, {
            inDanger: dangerSet.has(`${hoverCell.row},${hoverCell.col}`)
          });
          if (!info) return null;

          // Position smartly so tooltip stays inside board bounds
          const placeBelow = hoverCell.row <= 1;
          const alignLeft = hoverCell.col <= 1;
          const alignRight = hoverCell.col >= boardSize - 2;
          const topPct = ((hoverCell.row + (placeBelow ? 1 : 0)) / boardSize) * 100;
          const leftPct = alignLeft
            ? (hoverCell.col / boardSize) * 100
            : alignRight
              ? ((hoverCell.col + 1) / boardSize) * 100
              : ((hoverCell.col + 0.5) / boardSize) * 100;

          const transformX = alignLeft ? '0%' : alignRight ? '-100%' : '-50%';
          const transformY = placeBelow ? '8px' : 'calc(-100% - 8px)';

          return (
            <div
              className="tile-tooltip"
              style={{
                top: `${topPct}%`,
                left: `${leftPct}%`,
                transform: `translate(${transformX}, ${transformY})`
              }}
              role="tooltip"
            >
              <div className="tile-tooltip-head">
                <span className="tile-tooltip-title">{info.title}</span>
                <span className="tile-tooltip-coord">
                  {String.fromCharCode(65 + hoverCell.col)}{hoverCell.row + 1}
                </span>
              </div>
              {info.tags.length > 0 && (
                <div className="tile-tooltip-tags">
                  {info.tags.map((tg) => (
                    <span key={tg.text} className={`tt-tag ${tg.kind}`}>{tg.text}</span>
                  ))}
                </div>
              )}
              <p className="tile-tooltip-desc">{info.desc}</p>
              {info.inDanger && (
                <div className="tile-tooltip-danger">⚠ In Monster Line of Sight</div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
