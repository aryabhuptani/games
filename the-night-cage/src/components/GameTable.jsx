import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Board, getRotatedDirgeCellsClient } from './Board.jsx';
import { TileSVG, PrisonerCandleSVG } from './TileArt.jsx';
import { soundEngine } from '../utils/sound.js';
import { getTileTooltip } from '../utils/tileInfo.js';

const BASE_EXITS = {
  start: [0, 1],
  straight: [0, 2],
  t: [0, 1, 3],
  fourway: [0, 1, 2, 3],
  key: [0, 1, 2, 3],
  gate: [0, 1, 2, 3],
  wax_eater: [0, 1, 2, 3],
  keeper: [0, 1, 2, 3],
  pit_fiend: [0, 1, 2, 3],
  pathless: [0, 1, 2, 3],
  omen: [0, 1, 2, 3],
  pit: []
};

function getValidRots(tileType, requiredExit) {
  if (requiredExit === null || requiredExit === undefined) return [0, 1, 2, 3];
  const base = BASE_EXITS[tileType] || [];
  const valid = [];
  for (let rot = 0; rot < 4; rot++) {
    const rotated = base.map((d) => (d + rot) % 4);
    if (rotated.includes(requiredExit)) valid.push(rot);
  }
  return valid.length > 0 ? valid : [0];
}

function isSymmetricTile(type) {
  return !['start', 'straight', 't'].includes(type);
}

function prettyTileName(type) {
  const m = {
    start: 'Start Passage',
    straight: 'Straight (Crumbling)',
    t: 'T-Passage',
    fourway: '4-Way Crossroads',
    key: 'Key Chamber',
    gate: 'Iron Gate',
    wax_eater: 'Wax Eater',
    keeper: 'Keeper',
    pit_fiend: 'Pit Fiend',
    pathless: 'The Pathless',
    omen: 'Omen',
    pit: 'Pit'
  };
  return m[type] || type;
}

export function GameTable({
  room,
  youId,
  pings,
  onAction,
  onUndo,
  onPingCell,
  onSendChat,
  onReturnLobby,
  onLeaveRoom,
  onCopyInvite,
  onOpenRules
}) {
  const gs = room.gameState;
  const isHost = room.hostId === youId;
  const isSpectator = Boolean(room.players.find((p) => p.id === youId)?.isSpectator);
  const activePrisoner = gs.prisoners[gs.actingPrisonerId];
  const canAct =
    room.players.filter((p) => !p.isSpectator).length <= 1 ||
    gs.actingControllerPlayerId === youId;

  const [selectedCell, setSelectedCell] = useState(null);
  const [hoverCell, setHoverCell] = useState(null);
  const [hoveredInfoTile, setHoveredInfoTile] = useState(null);
  const [previewRot, setPreviewRot] = useState(0);
  const [pingMode, setPingMode] = useState(false);
  const [muted, setMuted] = useState(soundEngine.muted);
  const [rightTab, setRightTab] = useState('chronicle'); // 'chronicle' | 'discard'
  const [chatText, setChatText] = useState('');
  const railBodyRef = useRef(null);

  // Reset selection & snap to a valid rotation when subphase / pending tile changes
  const pendingKey = `${gs.phase}_${gs.subphase}_${gs.turnIndex}_${gs.pending?.tile?.id || ''}_${gs.pending?.drawnTile?.id || ''}_${gs.pending?.chosenSpace?.row ?? ''}`;

  useEffect(() => {
    setSelectedCell(null);
    if (gs.subphase === 'place_drawn' && gs.pending?.validTargets?.length === 1) {
      const only = gs.pending.validTargets[0];
      setSelectedCell({ row: only.row, col: only.col });
      const rots = getValidRots(gs.pending.tile.type, only.requiredExit);
      setPreviewRot(rots[0]);
    } else if (gs.subphase === 'lights_out_move' && gs.pending) {
      setSelectedCell({ row: gs.pending.targetRow, col: gs.pending.targetCol });
      const rots = getValidRots(gs.pending.tile.type, gs.pending.requiredExit);
      setPreviewRot(rots[0]);
    } else if (gs.subphase === 'fall_land' && gs.pending?.chosenSpace && gs.pending?.drawnTile) {
      setSelectedCell(gs.pending.chosenSpace);
      setPreviewRot(0);
    } else if (gs.subphase === 'scramble' && gs.pending?.chosenOption && gs.pending?.drawnTile) {
      const opt = gs.pending.chosenOption;
      setSelectedCell({ row: opt.row, col: opt.col });
      const rots = getValidRots(gs.pending.drawnTile.type, (opt.dir + 2) % 4);
      setPreviewRot(rots[0]);
    } else {
      setPreviewRot(0);
    }
  }, [pendingKey]);

  // Auto-scroll chronicle strictly inside its container (never scrolls the window)
  useEffect(() => {
    if (rightTab === 'chronicle' && railBodyRef.current) {
      railBodyRef.current.scrollTop = railBodyRef.current.scrollHeight;
    }
  }, [gs.log.length, room.chat.length, rightTab]);

  // Helper to cycle valid rotations (freely before selecting a cell, or valid connecting rots once selected)
  const handleRotate = () => {
    if (!canAct) return;
    if (gs.subphase === 'place_start' || gs.subphase === 'place_dirge') {
      setPreviewRot((r) => (r + 1) % 4);
      return;
    }
    if (gs.subphase === 'place_drawn' && gs.pending) {
      if (selectedCell) {
        const target = gs.pending.validTargets.find((t) => t.row === selectedCell.row && t.col === selectedCell.col);
        const rots = getValidRots(gs.pending.tile.type, target?.requiredExit ?? null);
        const idx = rots.indexOf(previewRot);
        setPreviewRot(rots[(idx + 1) % rots.length]);
      } else {
        // Pre-rotate freely before choosing which exit to place on!
        const stepMod = gs.pending.tile.type === 'straight' ? 2 : 4;
        setPreviewRot((r) => (r + 1) % stepMod);
      }
      return;
    }
    if (gs.subphase === 'lights_out_move' && gs.pending) {
      const rots = getValidRots(gs.pending.tile.type, gs.pending.requiredExit);
      const idx = rots.indexOf(previewRot);
      setPreviewRot(rots[(idx + 1) % rots.length]);
      return;
    }
    if (gs.subphase === 'fall_land' && gs.pending?.drawnTile) {
      setPreviewRot((r) => (r + 1) % 4);
      return;
    }
    if (gs.subphase === 'scramble' && gs.pending?.chosenOption && gs.pending?.drawnTile) {
      const rots = getValidRots(gs.pending.drawnTile.type, (gs.pending.chosenOption.dir + 2) % 4);
      const idx = rots.indexOf(previewRot);
      setPreviewRot(rots[(idx + 1) % rots.length]);
    }
  };

  // Keyboard shortcuts: R to rotate, Space/Enter to place, Ctrl/Cmd+Z to Undo
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        if (room.canUndo && !isSpectator && onUndo) {
          e.preventDefault();
          onUndo();
        }
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotate();
      } else if (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') {
        if (needsConfirmBtn) {
          e.preventDefault();
          confirmSelectedPlacement();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const confirmSelectedPlacement = () => {
    if (!canAct) return;
    if (gs.subphase === 'place_start' && selectedCell) {
      soundEngine.playTilePlace();
      onAction({ type: 'place_start', row: selectedCell.row, col: selectedCell.col, rot: previewRot });
    } else if (gs.subphase === 'place_drawn' && selectedCell) {
      soundEngine.playTilePlace();
      onAction({ type: 'place_drawn', row: selectedCell.row, col: selectedCell.col, rot: previewRot });
    } else if (gs.subphase === 'lights_out_move') {
      soundEngine.playTilePlace();
      onAction({ type: 'confirm_lights_out_move', rot: previewRot });
    } else if (gs.subphase === 'fall_land' && gs.pending?.chosenSpace && gs.pending?.drawnTile) {
      soundEngine.playTilePlace();
      onAction({ type: 'fall_confirm_tile', rot: previewRot });
    } else if (gs.subphase === 'scramble' && gs.pending?.chosenOption && gs.pending?.drawnTile) {
      soundEngine.playTilePlace();
      onAction({ type: 'scramble_confirm_tile', rot: previewRot });
    }
  };

  const handleCellClick = (r, c) => {
    if (!canAct) return;

    if (gs.subphase === 'place_start') {
      if (selectedCell && selectedCell.row === r && selectedCell.col === c) {
        handleRotate();
      } else {
        setSelectedCell({ row: r, col: c });
      }
      return;
    }

    if (gs.subphase === 'place_drawn' && gs.pending) {
      const target = gs.pending.validTargets.find((t) => t.row === r && t.col === c);
      if (!target) return;
      const rots = getValidRots(gs.pending.tile.type, target.requiredExit);
      if (isSymmetricTile(gs.pending.tile.type)) {
        soundEngine.playTilePlace();
        onAction({ type: 'place_drawn', row: r, col: c, rot: rots[0] });
        return;
      }
      if (selectedCell && selectedCell.row === r && selectedCell.col === c) {
        const idx = rots.indexOf(previewRot);
        setPreviewRot(rots[(idx + 1) % rots.length]);
      } else {
        setSelectedCell({ row: r, col: c });
        // Keep the user's pre-rotated orientation if it legally connects to this exit!
        if (!rots.includes(previewRot)) {
          setPreviewRot(rots[0]);
        }
      }
      return;
    }

    if (gs.subphase === 'choose_action' && gs.legalActions) {
      const la = gs.legalActions;
      if (la.moves.some((m) => m.row === r && m.col === c)) {
        soundEngine.playStep();
        onAction({ type: 'move', row: r, col: c });
        return;
      }
      if (la.charges.some((m) => m.row === r && m.col === c)) {
        soundEngine.playMonsterScreech();
        onAction({ type: 'charge', row: r, col: c });
        return;
      }
      if (la.pitJumps.some((m) => m.row === r && m.col === c)) {
        soundEngine.playStep();
        onAction({ type: 'jump_pit', row: r, col: c });
        return;
      }
      if (la.lightsOutMoves.some((m) => m.row === r && m.col === c)) {
        soundEngine.playTilePlace();
        onAction({ type: 'lights_out_move_start', row: r, col: c });
        return;
      }
      return;
    }

    if (gs.subphase === 'lights_out_move') {
      if (isSymmetricTile(gs.pending.tile.type)) {
        soundEngine.playTilePlace();
        onAction({ type: 'confirm_lights_out_move', rot: 0 });
      } else {
        handleRotate();
      }
      return;
    }

    if (gs.subphase === 'fall_land' && gs.pending) {
      if (!gs.pending.chosenSpace) {
        soundEngine.playTilePlace();
        onAction({ type: 'fall_select_space', row: r, col: c });
      } else if (isSymmetricTile(gs.pending.drawnTile.type)) {
        soundEngine.playTilePlace();
        onAction({ type: 'fall_confirm_tile', rot: 0 });
      } else {
        handleRotate();
      }
      return;
    }

    if (gs.subphase === 'scramble' && gs.pending) {
      if (!gs.pending.chosenOption) {
        soundEngine.playStep();
        onAction({ type: 'scramble_choose', row: r, col: c });
      } else if (isSymmetricTile(gs.pending.drawnTile.type)) {
        soundEngine.playTilePlace();
        onAction({ type: 'scramble_confirm_tile', rot: 0 });
      } else {
        handleRotate();
      }
      return;
    }

    if (gs.subphase === 'stay_monster_swap') {
      soundEngine.playMonsterScreech();
      onAction({ type: 'confirm_stay_swap', row: r, col: c });
      return;
    }

    if (gs.subphase === 'final_flicker_discard') {
      soundEngine.playTilePlace();
      onAction({ type: 'final_flicker_remove', row: r, col: c });
      return;
    }

    if (gs.subphase === 'place_dirge' && gs.pending) {
      const anchorR = r - 1;
      const anchorC = c - 1;
      const rel = getRotatedDirgeCellsClient(previewRot);
      const abs = rel.map(([dr, dc]) => [anchorR + dr, anchorC + dc]);
      const inBounds = abs.every(([rr, cc]) => rr >= 0 && rr < gs.boardSize && cc >= 0 && cc < gs.boardSize);
      const coversOmen = abs.some(([rr, cc]) => rr === gs.pending.omenRow && cc === gs.pending.omenCol);
      if (inBounds && coversOmen) {
        soundEngine.playMonsterScreech();
        onAction({ type: 'place_dirge', anchorRow: anchorR, anchorCol: anchorC, rot: previewRot });
      }
    }
  };

  // Merge game log and player chat into one chronological feed
  const mergedChronicle = useMemo(() => {
    const items = [
      ...gs.log.map((l) => ({ ...l, kind: 'log' })),
      ...room.chat.map((c) => ({
        id: `chat_${c.id}`,
        time: c.time,
        type: c.system ? 'system' : 'chat-msg',
        text: c.system ? c.text : `${c.playerName}: ${c.text}`,
        kind: 'chat'
      }))
    ];
    items.sort((a, b) => a.time - b.time);
    return items.slice(-60);
  }, [gs.log, room.chat]);

  // True 0% -> 100% candle wax remaining percentage
  const stackPct = gs.initialStackSize > 0
    ? Math.max(0, Math.min(100, (gs.drawStackRemaining / gs.initialStackSize) * 100))
    : 0;

  // Keys currently held by prisoners
  const keysHeld = gs.prisoners.filter((p) => p.hasKey).length;

  // Contextual prompt banner text
  const getPromptBanner = () => {
    if (!canAct) {
      return {
        main: `Waiting for ${activePrisoner?.name || 'companion'}…`,
        sub: 'Right-click any space to ping and strategize together.'
      };
    }
    switch (gs.subphase) {
      case 'place_start':
        return {
          main: `${activePrisoner.name}: Place your Starting Candle`,
          sub: selectedCell
            ? 'Click tile or press R to rotate · Press Space to place.'
            : 'Click any dark space to select (or press R first to pre-rotate).'
        };
      case 'place_drawn':
        return {
          main: `Illuminate with ${prettyTileName(gs.pending?.tile?.type)}`,
          sub: isSymmetricTile(gs.pending?.tile?.type)
            ? 'Click any highlighted open passage to place this tile.'
            : 'Click tile or press R to rotate · Press Space to place.'
        };
      case 'choose_action':
        return {
          main: `${activePrisoner.name}'s Turn — ${activePrisoner.lightsOut ? 'LIGHTS OUT (Panicked!)' : 'Move or Stay'}`,
          sub: activePrisoner.lightsOut
            ? 'Click a glowing passage to stumble forward blindly, or spend 1 Nerve to Stay.'
            : 'Click a connected passage to Move, or Stay (+1 Nerve, burns 1 tile).'
        };
      case 'lights_out_move':
        return {
          main: `Blind Step: Orient ${prettyTileName(gs.pending?.tile?.type)}`,
          sub: 'Click tile or press R to rotate · Press Space to place.'
        };
      case 'fall_land':
        return {
          main: `${activePrisoner.name} is Falling!`,
          sub: gs.pending?.chosenSpace
            ? `Click tile or press R to rotate ${prettyTileName(gs.pending.drawnTile?.type)} · Press Space to land.`
            : 'Select a highlighted open space along your Fall line to land.'
        };
      case 'scramble':
        return {
          main: `Scramble away from the Monster!`,
          sub: gs.pending?.chosenOption
            ? `Click tile or press R to rotate ${prettyTileName(gs.pending.drawnTile?.type)} · Press Space to place.`
            : 'Click an adjacent tile or open space to scramble onto.'
        };
      case 'stay_monster_swap':
        return {
          main: `Staying drew a ${prettyTileName(gs.pending?.tile?.type)}!`,
          sub: 'Click one of your connected tiles to replace it with this Monster.'
        };
      case 'place_dirge':
        return {
          main: 'THE DIRGE ARRIVES — Position the 9-Space Colossus',
          sub: 'Hover over the board overlapping the Omen (press R to rotate) and click to unleash it.'
        };
      case 'post_move_nerve':
        return {
          main: `${activePrisoner.name}: Spend 1 Nerve to Move Again?`,
          sub: `You have ${activePrisoner.nerve} Nerve remaining.`
        };
      case 'final_flicker_discard':
        return {
          main: 'FINAL FLICKERS — Extinguish 1 Tile',
          sub: 'Click any tile on the board to discard into Darkness, or spend 1 Nerve to Sustain.'
        };
      default:
        return { main: `${activePrisoner?.name}'s Turn`, sub: '' };
    }
  };

  const banner = getPromptBanner();

  const drawnPreviewTile =
    gs.subphase === 'place_drawn' ? gs.pending?.tile :
    gs.subphase === 'lights_out_move' ? gs.pending?.tile :
    gs.subphase === 'fall_land' ? gs.pending?.drawnTile :
    gs.subphase === 'scramble' ? gs.pending?.drawnTile :
    gs.subphase === 'stay_monster_swap' ? gs.pending?.tile :
    null;

  const needsConfirmBtn =
    canAct && (
      (gs.subphase === 'place_start' && Boolean(selectedCell)) ||
      (gs.subphase === 'place_drawn' && Boolean(selectedCell) && !isSymmetricTile(gs.pending?.tile?.type)) ||
      (gs.subphase === 'lights_out_move') ||
      (gs.subphase === 'fall_land' && Boolean(gs.pending?.chosenSpace && gs.pending?.drawnTile)) ||
      (gs.subphase === 'scramble' && Boolean(gs.pending?.chosenOption && gs.pending?.drawnTile))
    );

  const canRotateNow =
    canAct && (
      gs.subphase === 'place_start' ||
      gs.subphase === 'place_dirge' ||
      (gs.subphase === 'place_drawn' && !isSymmetricTile(gs.pending?.tile?.type)) ||
      (gs.subphase === 'lights_out_move' && !isSymmetricTile(gs.pending?.tile?.type)) ||
      (gs.subphase === 'fall_land' && Boolean(gs.pending?.drawnTile) && !isSymmetricTile(gs.pending?.drawnTile?.type)) ||
      (gs.subphase === 'scramble' && Boolean(gs.pending?.drawnTile) && !isSymmetricTile(gs.pending?.drawnTile?.type))
    );

  // Discard ledger rows
  const ledgerItems = [
    { key: 'gate', label: 'Iron Gates', total: gs.totalGatesInGame, criticalAt: gs.totalGatesInGame - 1 },
    ...(gs.config.advancedKeepers
      ? [{ key: 'keeper', label: 'Keepers (Keys)', total: gs.totalKeysInGame, criticalAt: gs.totalKeysInGame - gs.prisoners.length }]
      : [{ key: 'key', label: 'Key Chambers', total: gs.totalKeysInGame, criticalAt: gs.totalKeysInGame - gs.prisoners.length }]),
    { key: 'wax_eater', label: 'Wax Eaters', total: gs.config.advancedKeepers ? (gs.config.prisonerCount === 5 ? 3 : 4) : (gs.config.prisonerCount === 5 ? 10 : 12) },
    ...(gs.config.advancedPitFiends ? [{ key: 'pit_fiend', label: 'Pit Fiends', total: gs.config.difficulty === 'nightmare' ? 3 : 2 }] : []),
    ...(gs.config.bossPathless ? [{ key: 'pathless', label: 'The Pathless', total: gs.config.difficulty === 'nightmare' ? 3 : 2 }] : []),
    ...(gs.config.bossDirge ? [{ key: 'omen', label: 'Omens', total: 2 }] : []),
    { key: 'fourway', label: '4-Way Crosses', total: 12 },
    { key: 't', label: 'T-Passages', total: 32 },
    { key: 'straight', label: 'Straights', total: 10 }
  ];

  const handleChatSubmit = (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim());
    setChatText('');
  };

  return (
    <div className="table-shell">
      {/* Top Bar */}
      <header className="table-topbar">
        <div className="topbar-brand">
          <span className="topbar-title">The Night Cage</span>
          <button
            className="topbar-room-pill"
            onClick={onCopyInvite}
            title="Click to copy invite link"
          >
            ROOM {room.code}
          </button>
          <span style={{ fontSize: '0.75rem', color: 'var(--ink-ash)' }}>
            Round {gs.round} · Keys {keysHeld}/{gs.prisoners.length}
          </span>
        </div>

        <div className="topbar-controls">
          <button
            id="undo-action-btn"
            className="btn btn-sm"
            onClick={onUndo}
            disabled={!room.canUndo || isSpectator}
            title="Undo last action (Ctrl+Z)"
          >
            ↺ Undo
          </button>
          <button
            className={`btn btn-sm ${pingMode ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setPingMode((v) => !v)}
            title="Click cells to signal teammates (or right-click anytime)"
          >
            {pingMode ? 'Ping Mode: ON' : 'Ping'}
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setMuted(soundEngine.toggleMute())}
          >
            {muted ? 'Sound: Off' : 'Sound: On'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onOpenRules}>
            Rules
          </button>
          {isHost && (
            <button className="btn btn-ghost btn-sm" onClick={onReturnLobby}>
              Lobby
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={onLeaveRoom}>
            Leave
          </button>
        </div>
      </header>

      {/* Main Three-Column Tabletop */}
      <div className="table-workspace">
        {/* LEFT RAIL: Prisoners ABOVE the Burning Candle Pillar */}
        <aside className="left-rail">
          <div className="field-label" style={{ marginBottom: -4 }}>Prisoners</div>
          <div className="prisoner-list">
            {gs.prisoners.map((pr) => {
              const isTurn = gs.turnIndex === pr.id && gs.phase !== 'won' && gs.phase !== 'lost';
              return (
                <div
                  key={pr.id}
                  className={[
                    'prisoner-card',
                    isTurn ? 'active-turn' : '',
                    pr.lightsOut ? 'lights-out' : ''
                  ].join(' ')}
                >
                  <div className="prisoner-header">
                    <div className="prisoner-id-wrap">
                      <div style={{ width: 22, height: 28, flexShrink: 0 }}>
                        <PrisonerCandleSVG prisoner={pr} className="" />
                      </div>
                      <span className="prisoner-name">{pr.name}</span>
                    </div>
                    <span
                      className={`status-pill ${
                        pr.falling ? 'falling' : pr.lightsOut ? 'out' : 'lit'
                      }`}
                    >
                      {pr.falling ? 'Falling' : pr.lightsOut ? 'Lights Out' : 'Lit'}
                    </span>
                  </div>

                  <div className="prisoner-stats">
                    <div className="nerve-pips" title={`Nerve: ${pr.nerve}/2`}>
                      <span style={{ marginRight: 2 }}>Nerve</span>
                      <span className={`nerve-pip ${pr.nerve >= 1 ? 'filled' : ''}`} />
                      <span className={`nerve-pip ${pr.nerve >= 2 ? 'filled' : ''}`} />
                    </div>
                    <span className={`key-badge ${pr.hasKey ? 'held' : ''}`}>
                      {pr.hasKey ? 'Key Held' : 'No Key'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tall Melting Candle Bar that burns smoothly from 100% down to 0% */}
          <div className={`candle-pillar-card ${gs.finalFlickers ? 'final-flickers' : ''}`}>
            <div className="candle-pillar-header">
              <div>
                <div className="stack-meta-label">
                  {gs.finalFlickers ? 'FINAL FLICKERS' : 'Candlelight Left'}
                </div>
                <div id="draw-stack-count" className="stack-count-big">
                  {gs.drawStackRemaining}
                  <span style={{ fontSize: '0.82rem', color: 'var(--ink-ash)', fontWeight: 400 }}>
                    {' '}/ {gs.initialStackSize}
                  </span>
                </div>
              </div>
              <div className="candle-pillar-meta">
                <span>Keys {keysHeld}/{gs.prisoners.length}</span>
                {gs.config.bossDirge && <span>Omens {gs.omensRevealed}/2</span>}
              </div>
            </div>

            <div className="candle-chamber" aria-label={`Candlelight remaining: ${gs.drawStackRemaining} of ${gs.initialStackSize}`}>
              {/* Subtle vertical burn-scale ticks */}
              <div className="candle-scale" aria-hidden="true">
                <span>100%</span>
                <span>50%</span>
                <span>0%</span>
              </div>

              {/* Dynamic shrinking candle column standing on wrought-iron dish */}
              <div className="candle-pillar-stage">
                <div className="candle-pillar-track">
                  <div
                    className="candle-pillar-wax-wrap"
                    style={{ height: `${stackPct}%` }}
                  >
                    {/* Flame / smoke floats right atop the melting wick */}
                    <div className="candle-pillar-wick-area" aria-hidden="true">
                      {!gs.finalFlickers && gs.drawStackRemaining > 0 ? (
                        <>
                          <div className="candle-pillar-halo" />
                          <svg viewBox="0 0 28 38" className="candle-pillar-flame">
                            <path d="M14,2 C22,14 23,26 14,34 C5,26 6,14 14,2 Z" fill="#e8a23e" />
                            <path d="M14,12 C18.5,19 19,27 14,32 C9,27 9.5,19 14,12 Z" fill="#fff6dc" />
                          </svg>
                        </>
                      ) : (
                        <svg viewBox="0 0 28 38" className="candle-pillar-smoke">
                          <path d="M14,34 Q9,24 15,17 Q20,10 13,3" fill="none" stroke="#9e968c" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
                          <circle cx="14" cy="34" r="3" fill="#d94c3d" />
                        </svg>
                      )}
                      <div className="candle-pillar-wick" />
                    </div>

                    {gs.drawStackRemaining > 0 && (
                      <div className="candle-pillar-wax">
                        <div className="candle-wax-drip" />
                        <div className="candle-wax-drip drip-2" />
                      </div>
                    )}
                  </div>
                </div>
                <div className="candle-iron-dish" />
              </div>

              {/* Slim mirrored progress bar gauge */}
              <div className="candle-bar-track" aria-hidden="true">
                <div
                  className={`candle-bar-fill ${gs.finalFlickers || stackPct <= 18 ? 'low' : ''}`}
                  style={{ height: `${stackPct}%` }}
                />
              </div>
            </div>
          </div>
        </aside>

        {/* CENTER STAGE: Action Banner + Board */}
        <main className="board-stage">
          <div className="action-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
              {drawnPreviewTile && (() => {
                const dInfo = getTileTooltip(drawnPreviewTile);
                return (
                  <div
                    className="drawn-tray has-inline-tooltip"
                    onClick={() => canRotateNow && handleRotate()}
                    title={canRotateNow ? 'Click to rotate tile (R)' : undefined}
                  >
                    <div className="drawn-preview-box">
                      <TileSVG tile={drawnPreviewTile} rotOverride={previewRot} />
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--wax-bright)', fontWeight: 600 }}>
                      {prettyTileName(drawnPreviewTile.type)}
                    </div>
                    {dInfo && (
                      <div className="inline-tile-tooltip" role="tooltip">
                        <div className="tile-tooltip-head">
                          <span className="tile-tooltip-title">{dInfo.title}</span>
                        </div>
                        {dInfo.tags.length > 0 && (
                          <div className="tile-tooltip-tags">
                            {dInfo.tags.map((tg) => (
                              <span key={tg.text} className={`tt-tag ${tg.kind}`}>{tg.text}</span>
                            ))}
                          </div>
                        )}
                        <p className="tile-tooltip-desc">{dInfo.desc}</p>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div>
                <div id="turn-banner-main" className="action-prompt-text">{banner.main}</div>
                {banner.sub && <div className="action-prompt-sub">{banner.sub}</div>}
              </div>
            </div>

            <div className="action-buttons">
              {canRotateNow && (
                <button id="rotate-tile-btn" className="btn btn-sm" onClick={handleRotate}>
                  Rotate (R)
                </button>
              )}

              {needsConfirmBtn && (
                <button id="confirm-place-btn" className="btn btn-primary btn-sm" onClick={confirmSelectedPlacement}>
                  Place (Space)
                </button>
              )}

              {canAct && gs.subphase === 'choose_action' && gs.legalActions?.canStay && (
                <button
                  id="stay-action-btn"
                  className="btn btn-sm"
                  onClick={() => {
                    soundEngine.playStep();
                    onAction({ type: 'stay' });
                  }}
                >
                  {gs.legalActions.stayCostsNerve ? 'Stay (1 Nerve)' : 'Stay (+1 Nerve)'}
                </button>
              )}

              {canAct && gs.subphase === 'choose_action' && gs.legalActions?.keyPassTargets?.map((t) => (
                <button
                  key={t.prisonerId}
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    soundEngine.playKeyChime();
                    onAction({ type: 'pass_key', targetPrisonerId: t.prisonerId });
                  }}
                >
                  Pass Key → {t.name}
                </button>
              ))}

              {canAct && gs.subphase === 'post_move_nerve' && (
                <>
                  <button
                    id="move-again-btn"
                    className="btn btn-primary btn-sm"
                    onClick={() => onAction({ type: 'spend_nerve_move_again' })}
                  >
                    Move Again (1 Nerve)
                  </button>
                  <button
                    id="end-turn-btn"
                    className="btn btn-sm"
                    onClick={() => onAction({ type: 'end_turn' })}
                  >
                    End Turn
                  </button>
                </>
              )}

              {canAct && gs.subphase === 'final_flicker_discard' && activePrisoner?.nerve >= 1 && (
                <button
                  id="sustain-nerve-btn"
                  className="btn btn-primary btn-sm"
                  onClick={() => onAction({ type: 'sustain_nerve' })}
                >
                  Sustain Light (1 Nerve)
                </button>
              )}
            </div>
          </div>

          <Board
            gameState={gs}
            canAct={canAct}
            pingMode={pingMode}
            pings={pings}
            selectedCell={selectedCell}
            previewRot={previewRot}
            hoverCell={hoverCell}
            onHoverCell={setHoverCell}
            onCellClick={handleCellClick}
            onPingCell={(r, c) => {
              soundEngine.playPing();
              onPingCell(r, c);
            }}
          />
        </main>

        {/* RIGHT RAIL: Chronicle/Chat & Discard Ledger */}
        <aside className="right-rail">
          <div className="rail-tabs">
            <button
              className={`rail-tab ${rightTab === 'chronicle' ? 'active' : ''}`}
              onClick={() => setRightTab('chronicle')}
            >
              Chronicle
            </button>
            <button
              className={`rail-tab ${rightTab === 'discard' ? 'active' : ''}`}
              onClick={() => setRightTab('discard')}
            >
              Discard Ledger
            </button>
          </div>

          {rightTab === 'chronicle' ? (
            <>
              <div ref={railBodyRef} className="rail-body" id="chronicle-scroll-box">
                {mergedChronicle.map((entry) => (
                  <div key={entry.id} className={`log-entry ${entry.type || ''}`}>
                    {entry.text}
                  </div>
                ))}
              </div>
              <form className="chat-form" onSubmit={handleChatSubmit}>
                <input
                  className="chat-input"
                  type="text"
                  placeholder="Whisper to teammates…"
                  maxLength={200}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button type="submit" className="btn btn-sm">Send</button>
              </form>
            </>
          ) : (
            <div className="rail-body">
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-ash)', marginBottom: 4 }}>
                Hover any tile or monster to inspect its rules.
              </div>
              <div className="ledger-grid">
                {ledgerItems.map((item) => {
                  const lost = gs.discardCounts[item.key] || 0;
                  const isCrit = item.criticalAt !== undefined && lost >= item.criticalAt;
                  const sampleTile = {
                    id: `led_${item.key}`,
                    type: item.key,
                    hasKey: true,
                    crumbling: item.key === 'straight' || item.key === 'key',
                    facing: 0
                  };
                  return (
                    <div
                      key={item.key}
                      className={`ledger-row ${hoveredInfoTile?.type === item.key ? 'is-hovered' : ''}`}
                      onMouseEnter={() => setHoveredInfoTile(sampleTile)}
                      onMouseLeave={() => setHoveredInfoTile(null)}
                    >
                      <div className="ledger-left">
                        <div className="ledger-thumb">
                          <TileSVG tile={sampleTile} />
                        </div>
                        <span>{item.label}</span>
                      </div>
                      <span className={`ledger-count ${isCrit ? 'critical' : ''}`}>
                        {lost} / {item.total}
                      </span>
                    </div>
                  );
                })}
              </div>

              {hoveredInfoTile && (() => {
                const lInfo = getTileTooltip(hoveredInfoTile);
                if (!lInfo) return null;
                return (
                  <div className="ledger-inspector">
                    <div className="tile-tooltip-head">
                      <span className="tile-tooltip-title">{lInfo.title}</span>
                    </div>
                    {lInfo.tags.length > 0 && (
                      <div className="tile-tooltip-tags">
                        {lInfo.tags.map((tg) => (
                          <span key={tg.text} className={`tt-tag ${tg.kind}`}>{tg.text}</span>
                        ))}
                      </div>
                    )}
                    <p className="tile-tooltip-desc">{lInfo.desc}</p>
                  </div>
                );
              })()}
            </div>
          )}
        </aside>
      </div>

      {/* MODAL: BLOCK MONSTER ATTACK WITH NERVE */}
      {gs.subphase === 'block_prompt' && gs.pending?.currentHit && (
        <div className="modal-backdrop">
          <div className="modal-card danger" role="dialog" aria-label="Monster Attack">
            <h2 className="modal-title">Monster Strike!</h2>
            <p className="modal-copy">
              <strong>{gs.prisoners[gs.pending.currentHit.prisonerId]?.name}</strong>: {gs.pending.currentHit.reason}.
              You will go <strong>Lights Out</strong> and burn <strong>{gs.pending.currentHit.discardCount} tiles</strong> from the candle stack.
              {canAct
                ? ' Spend 1 Nerve to Block and burn only 2 tiles instead?'
                : ' Waiting for them to decide whether to Block with Nerve…'}
            </p>
            {canAct && (
              <div className="modal-actions">
                <button
                  className="btn"
                  onClick={() => onAction({ type: 'resolve_block', block: false })}
                >
                  Take Full Hit (3 tiles)
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => onAction({ type: 'resolve_block', block: true })}
                >
                  Block with 1 Nerve (2 tiles)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: CHOOSE FALL EDGE (ROW OR COLUMN) */}
      {gs.subphase === 'choose_fall_edge' && gs.pending && (
        <div className="modal-backdrop">
          <div className="modal-card" role="dialog" aria-label="Falling into a Pit">
            <h2 className="modal-title">Falling Through Darkness</h2>
            <p className="modal-copy">
              <strong>{gs.prisoners[gs.pending.prisonerId]?.name}</strong> plunged into the Pit at ({gs.pending.pitRow + 1}, {String.fromCharCode(65 + gs.pending.pitCol)}).
              {canAct
                ? ' Choose whether to drift along this Row or Column edge — at the start of your next turn you will land on an open space along that line.'
                : ' Waiting for them to choose a fall line…'}
            </p>
            {canAct && (
              <div className="modal-actions">
                <button
                  className="btn btn-primary"
                  onClick={() => onAction({ type: 'choose_fall_edge', axis: 'row' })}
                >
                  Row {gs.pending.pitRow + 1} Edge
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => onAction({ type: 'choose_fall_edge', axis: 'col' })}
                >
                  Column {String.fromCharCode(65 + gs.pending.pitCol)} Edge
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: GAME OVER (VICTORY OR DEFEAT) */}
      {(gs.phase === 'won' || gs.phase === 'lost') && (
        <div className="modal-backdrop">
          <div className={`modal-card ${gs.phase === 'lost' ? 'danger' : ''}`} role="dialog" aria-label="Game Ended">
            <h2 className="modal-title">
              {gs.phase === 'won' ? 'Escaped The Night Cage' : 'Consumed by Eternal Darkness'}
            </h2>
            <p className="modal-copy">{gs.endReason}</p>

            <div className="stats-strip">
              <div className="stat-box">
                <div className="stat-val">{gs.round}</div>
                <div className="stat-lbl">Rounds</div>
              </div>
              <div className="stat-box">
                <div className="stat-val">{gs.stats.keysCollected}</div>
                <div className="stat-lbl">Keys Claimed</div>
              </div>
              <div className="stat-box">
                <div className="stat-val">{gs.stats.monstersTriggered}</div>
                <div className="stat-lbl">Attacks</div>
              </div>
            </div>

            <div className="modal-actions">
              <button className="btn" onClick={onLeaveRoom}>
                Leave Room
              </button>
              {isHost && (
                <button className="btn btn-primary" onClick={onReturnLobby}>
                  Play Again in Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
