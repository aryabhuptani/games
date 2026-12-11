import {
  DIRS,
  PRISONER_PRESETS,
  MONSTER_TYPES,
  DEFAULT_CONFIG,
  rotateDir,
  oppositeDir,
  getTileExits,
  wrapCoord,
  stepCoord,
  getRotatedDirgeCells
} from './constants.js';

function shuffle(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeTileFactory() {
  let seq = 1;
  return function makeTile(type, extra = {}) {
    return {
      id: `t${seq++}`,
      type,
      rot: 0,
      crumbling: Boolean(extra.crumbling),
      hasKey: Boolean(extra.hasKey),
      facing: extra.facing ?? null,
      dirgePitId: extra.dirgePitId ?? null
    };
  };
}

export function buildDrawStack(config, rng = Math.random) {
  const makeTile = makeTileFactory();
  const is5p = config.prisonerCount === 5;

  // Opening tiles set aside on top of the stack (official rulebook p. 6)
  const openTCount = is5p ? 5 : 4;
  const openFourCount = is5p ? 3 : 2;
  const openStraightCount = 2;

  const opening = [];
  for (let i = 0; i < openTCount; i++) opening.push(makeTile('t', { crumbling: false }));
  for (let i = 0; i < openFourCount; i++) opening.push(makeTile('fourway', { crumbling: false }));
  for (let i = 0; i < openStraightCount; i++) opening.push(makeTile('straight', { crumbling: true }));

  const main = [];
  // Remaining passages (total: 10 straight, 30 regular T + 2 crumbling T, 12 fourway, 4 gates)
  for (let i = 0; i < 10 - openStraightCount; i++) main.push(makeTile('straight', { crumbling: true }));
  for (let i = 0; i < 30 - openTCount; i++) main.push(makeTile('t', { crumbling: false }));
  for (let i = 0; i < 2; i++) main.push(makeTile('t', { crumbling: true }));
  for (let i = 0; i < 12 - openFourCount; i++) main.push(makeTile('fourway', { crumbling: false }));
  for (let i = 0; i < 4; i++) main.push(makeTile('gate', { crumbling: false }));

  // Difficulty key modifier
  const keyDelta = config.difficulty === 'forgiving' ? 1 : config.difficulty === 'nightmare' ? -1 : 0;
  const baseKeyCount = is5p ? 7 : 6;
  const keyCount = Math.max(config.prisonerCount, Math.min(8, baseKeyCount + keyDelta));

  if (config.advancedKeepers) {
    // Official Advanced Game: replace all Key tiles with Keepers and reduce Wax Eaters
    const waxCount = is5p ? 3 : 4;
    for (let i = 0; i < waxCount; i++) main.push(makeTile('wax_eater'));
    for (let i = 0; i < keyCount; i++) main.push(makeTile('keeper', { hasKey: true }));
  } else {
    const waxCount = is5p ? 10 : 12;
    for (let i = 0; i < waxCount; i++) main.push(makeTile('wax_eater'));
    for (let i = 0; i < keyCount; i++) main.push(makeTile('key', { crumbling: true, hasKey: true }));
  }

  if (config.advancedPitFiends) {
    const pfCount = config.difficulty === 'nightmare' ? 3 : 2;
    for (let i = 0; i < pfCount; i++) main.push(makeTile('pit_fiend'));
  }

  if (config.bossPathless) {
    const pathlessCount = config.difficulty === 'nightmare' ? 3 : 2;
    for (let i = 0; i < pathlessCount; i++) main.push(makeTile('pathless'));
  }

  if (config.bossDirge) {
    for (let i = 0; i < 2; i++) main.push(makeTile('omen'));
  }

  const shuffledOpening = shuffle(opening, rng);
  const shuffledMain = shuffle(main, rng);
  // Top of stack is end of array (.pop() draws from top)
  const stack = [...shuffledMain, ...shuffledOpening];

  return {
    stack,
    totalKeysInGame: keyCount,
    totalGatesInGame: 4,
    nextSeq: 200
  };
}

export function createInitialGameState(rawConfig = {}, players = [], rng = Math.random) {
  const config = { ...DEFAULT_CONFIG, ...rawConfig };
  config.prisonerCount = config.prisonerCount === 5 ? 5 : 4;
  const boardSize = config.prisonerCount === 5 ? 7 : 6;
  const { stack, totalKeysInGame, totalGatesInGame } = buildDrawStack(config, rng);

  // Assign prisoners to connected players according to official rules:
  // 1p: controls all 4
  // 2p: p0 controls [0,1], p1 controls [2,3]
  // 3p: p0->0, p1->1, p2->2, and prisoner 3 is shared via rotating 4th prisoner marker
  // 4p/5p: 1 prisoner each
  const activePlayers = players.filter((p) => !p.isSpectator);
  const prisoners = [];
  for (let i = 0; i < config.prisonerCount; i++) {
    const preset = PRISONER_PRESETS[i];
    let ownerPlayerId = null;
    let shared = false;
    if (activePlayers.length === 1) {
      ownerPlayerId = activePlayers[0].id;
    } else if (activePlayers.length === 2) {
      ownerPlayerId = i < 2 ? activePlayers[0].id : activePlayers[1].id;
    } else if (activePlayers.length === 3 && config.prisonerCount === 4) {
      if (i < 3) ownerPlayerId = activePlayers[i].id;
      else {
        ownerPlayerId = activePlayers[0].id;
        shared = true;
      }
    } else if (activePlayers.length > 0) {
      ownerPlayerId = activePlayers[i % activePlayers.length].id;
    }

    const ownerPlayer = activePlayers.find((p) => p.id === ownerPlayerId);
    prisoners.push({
      id: i,
      name: ownerPlayer && !shared
        ? (activePlayers.length <= 2 ? `${ownerPlayer.name} (${preset.name})` : ownerPlayer.name)
        : (shared ? `Shared (${preset.name})` : preset.name),
      colorName: preset.name,
      color: preset.color,
      glow: preset.glow,
      candleShape: preset.candleShape,
      ownerPlayerId,
      shared,
      row: null,
      col: null,
      nerve: 1,
      hasKey: false,
      lightsOut: false,
      falling: false,
      fallAxis: null, // 'row' | 'col'
      fallLine: null, // row or col index
      placedStart: false
    });
  }

  const board = Array.from({ length: boardSize }, () => Array(boardSize).fill(null));

  const state = {
    config,
    boardSize,
    phase: 'setup', // 'setup' | 'playing' | 'won' | 'lost'
    subphase: 'place_start',
    // subphases:
    // 'place_start' | 'place_drawn' | 'choose_action' | 'lights_out_move'
    // 'fall_land' | 'choose_fall_edge' | 'stay_monster_swap' | 'block_prompt'
    // 'scramble' | 'place_dirge' | 'post_move_nerve' | 'final_flicker_discard'
    turnIndex: 0,
    round: 1,
    sharedFourthHolderIdx: 0,
    activePlayerIds: activePlayers.map((p) => p.id),
    board,
    prisoners,
    drawStack: stack,
    initialStackSize: stack.length,
    discardCounts: {
      straight: 0,
      t: 0,
      fourway: 0,
      key: 0,
      gate: 0,
      wax_eater: 0,
      keeper: 0,
      pit_fiend: 0,
      pathless: 0,
      omen: 0,
      start: 0,
      pit: 0
    },
    discardPile: [],
    totalKeysInGame,
    totalGatesInGame,
    finalFlickers: false,
    omensRevealed: 0,
    dirgeSummoned: false,
    dirgePitCounter: 1,
    pending: null,
    // pending holds contextual data for interactive subphases:
    // e.g. { tile, validTargets, originR, originC, afterComplete, hits, fallQueue, omenPos, etc. }
    lastEvent: { type: 'game_start', message: 'Your candles spark to life in the suffocating dark.' },
    log: [
      { id: 1, time: Date.now(), type: 'system', text: 'You awake in the dark. Place your starting candles one by one.' }
    ],
    stats: {
      turnsTaken: 0,
      tilesBurned: 0,
      monstersTriggered: 0,
      keysCollected: 0,
      lightsOutCount: 0,
      relights: 0
    },
    endReason: null,
    logSeq: 2
  };

  return state;
}

function addLog(state, type, text) {
  state.log.push({ id: state.logSeq++, time: Date.now(), type, text });
  if (state.log.length > 120) state.log.shift();
}

export function getActivePrisoner(state) {
  return state.prisoners[state.turnIndex];
}

export function getControllerPlayerId(state, prisonerId) {
  const p = state.prisoners[prisonerId];
  if (!p) return null;
  if (p.shared && state.activePlayerIds.length > 0) {
    return state.activePlayerIds[state.sharedFourthHolderIdx % state.activePlayerIds.length];
  }
  return p.ownerPlayerId;
}

export function isControlledBy(state, playerId, prisonerId) {
  if (state.activePlayerIds.length <= 1) return true;
  return getControllerPlayerId(state, prisonerId) === playerId;
}

export function getPrisonersAt(state, r, c) {
  return state.prisoners.filter((p) => !p.falling && p.row === r && p.col === c);
}

export function areMutuallyConnected(state, r1, c1, dir) {
  const t1 = state.board[r1][c1];
  if (!t1 || t1.type === 'pit') return false;
  const exits1 = getTileExits(t1);
  if (!exits1.includes(dir)) return false;
  const [r2, c2] = stepCoord(r1, c1, dir, state.boardSize);
  const t2 = state.board[r2][c2];
  if (!t2 || t2.type === 'pit') return false;
  const exits2 = getTileExits(t2);
  return exits2.includes(oppositeDir(dir));
}

export function getValidRotationsForConnection(tileType, requiredDirFromTile) {
  if (tileType === 'pit') return [0];
  const valid = [];
  for (let rot = 0; rot < 4; rot++) {
    const exits = getTileExits({ type: tileType, rot });
    if (exits.includes(requiredDirFromTile)) valid.push(rot);
  }
  return valid;
}

// Compute set of illuminated cell keys "r,c"
export function computeIlluminatedCells(state) {
  const lit = new Set();
  for (const p of state.prisoners) {
    if (p.falling || p.row === null || p.col === null) continue;
    lit.add(`${p.row},${p.col}`);
    if (p.lightsOut) continue;
    const tile = state.board[p.row][p.col];
    if (!tile || tile.type === 'pit') continue;
    const exits = getTileExits(tile);
    for (const dir of exits) {
      const [nr, nc] = stepCoord(p.row, p.col, dir, state.boardSize);
      lit.add(`${nr},${nc}`);
    }
  }
  return lit;
}

function recordDiscard(state, tile) {
  if (!tile) return;
  const t = tile.originalType || tile.type;
  if (state.discardCounts[t] !== undefined) {
    state.discardCounts[t]++;
  } else {
    state.discardCounts.pit++;
  }
  state.discardPile.push({ id: tile.id, type: t });
  state.stats.tilesBurned++;
}

// Remove all tiles no longer illuminated (respecting Keepers & Dirge chasm)
export function discardUnlitTiles(state) {
  const lit = computeIlluminatedCells(state);

  // Check which dirgePitIds have at least one illuminated cell
  const activeDirgePits = new Set();
  for (let r = 0; r < state.boardSize; r++) {
    for (let c = 0; c < state.boardSize; c++) {
      const tile = state.board[r][c];
      if (tile && tile.dirgePitId && lit.has(`${r},${c}`)) {
        activeDirgePits.add(tile.dirgePitId);
      }
    }
  }

  let removed = 0;
  for (let r = 0; r < state.boardSize; r++) {
    for (let c = 0; c < state.boardSize; c++) {
      const tile = state.board[r][c];
      if (!tile) continue;
      if (lit.has(`${r},${c}`)) continue;
      // Keepers persist in darkness until their Key is claimed!
      if (tile.type === 'keeper') continue;
      // Dirge giant pit persists while ANY of its 9 spaces is lit!
      if (tile.dirgePitId && activeDirgePits.has(tile.dirgePitId)) continue;

      state.board[r][c] = null;
      if (!tile.dirgePitId) {
        recordDiscard(state, tile);
      }
      removed++;
    }
  }
  return removed;
}

// Check and apply relighting when a Lights Out prisoner is connected to a Lit prisoner
export function checkRelighting(state) {
  const newlyRelit = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of state.prisoners) {
      if (!p.lightsOut || p.falling || p.row === null) continue;
      for (let dir = 0; dir < 4; dir++) {
        if (!areMutuallyConnected(state, p.row, p.col, dir)) continue;
        const [nr, nc] = stepCoord(p.row, p.col, dir, state.boardSize);
        const others = getPrisonersAt(state, nr, nc);
        if (others.some((o) => !o.lightsOut)) {
          p.lightsOut = false;
          newlyRelit.push(p.id);
          state.stats.relights++;
          addLog(state, 'relight', `${p.name}'s candle catches flame again from a companion's light!`);
          changed = true;
          break;
        }
      }
    }
  }
  return newlyRelit;
}

// Find all empty spaces that need to be illuminated for a given list of prisoner IDs
export function findEmptyExitsForPrisoners(state, prisonerIds) {
  const targets = [];
  const seen = new Set();
  for (const pid of prisonerIds) {
    const p = state.prisoners[pid];
    if (!p || p.falling || p.lightsOut || p.row === null) continue;
    const tile = state.board[p.row][p.col];
    if (!tile || tile.type === 'pit') continue;
    for (const dir of getTileExits(tile)) {
      const [nr, nc] = stepCoord(p.row, p.col, dir, state.boardSize);
      const key = `${nr},${nc}`;
      if (!state.board[nr][nc] && !seen.has(key)) {
        seen.add(key);
        targets.push({
          row: nr,
          col: nc,
          sourceRow: p.row,
          sourceCol: p.col,
          dirFromSource: dir,
          requiredExit: oppositeDir(dir),
          prisonerId: p.id
        });
      }
    }
  }
  return targets;
}

// Compute sightlines for a monster at (mr, mc)
// mode: 'trigger' (for triggering) | 'attack' (for who gets hit)
export function getMonsterLineCells(state, mr, mc, mode = 'trigger') {
  const monster = state.board[mr][mc];
  if (!monster || !MONSTER_TYPES.has(monster.type) || monster.type === 'pit_fiend') {
    return [];
  }

  // The Pathless attacks entire row and column ignoring walls/gaps/pits!
  if (monster.type === 'pathless' && mode === 'attack') {
    const cells = [];
    for (let i = 0; i < state.boardSize; i++) {
      if (i !== mc) cells.push({ row: mr, col: i, dir: i > mc ? 1 : 3 });
      if (i !== mr) cells.push({ row: i, col: mc, dir: i > mr ? 2 : 0 });
    }
    return cells;
  }

  // Determine directions this monster can look
  let dirs = [0, 1, 2, 3];
  if (monster.type === 'keeper' && monster.facing !== null) {
    const rear = oppositeDir(monster.facing);
    dirs = dirs.filter((d) => d !== rear);
  }

  const cells = [];
  for (const dir of dirs) {
    let curR = mr;
    let curC = mc;
    for (let step = 0; step < state.boardSize - 1; step++) {
      const curTile = state.board[curR][curC];
      if (!curTile || curTile.type === 'pit') break;
      if (!getTileExits(curTile).includes(dir)) break;

      const [nr, nc] = stepCoord(curR, curC, dir, state.boardSize);
      if (nr === mr && nc === mc) break;
      const nextTile = state.board[nr][nc];
      if (!nextTile || nextTile.type === 'pit') break;
      if (!getTileExits(nextTile).includes(oppositeDir(dir))) break;

      cells.push({ row: nr, col: nc, dir });
      curR = nr;
      curC = nc;
    }
  }
  return cells;
}

// Check if any monster currently has (r, c) in its trigger sightline
export function getMonstersSeeingCell(state, r, c) {
  const monsters = [];
  for (let mr = 0; mr < state.boardSize; mr++) {
    for (let mc = 0; mc < state.boardSize; mc++) {
      const tile = state.board[mr][mc];
      if (!tile || !MONSTER_TYPES.has(tile.type) || tile.type === 'pit_fiend') continue;
      const sight = getMonsterLineCells(state, mr, mc, 'trigger');
      if (sight.some((cell) => cell.row === r && cell.col === c)) {
        monsters.push({ row: mr, col: mc, tile });
      }
    }
  }
  return monsters;
}

// Expand chain reactions from an initial list of triggered monsters
function resolveTriggeredMonsterChain(state, initialMonsters, directHits = []) {
  const triggeredKeySet = new Set();
  const queue = [];

  for (const m of initialMonsters) {
    const key = `${m.row},${m.col}`;
    if (!triggeredKeySet.has(key)) {
      triggeredKeySet.add(key);
      queue.push(m);
    }
  }

  const allHits = [...directHits];
  const triggeredMonsters = [];

  while (queue.length > 0) {
    const current = queue.shift();
    const mTile = state.board[current.row][current.col];
    if (!mTile || !MONSTER_TYPES.has(mTile.type) || mTile.type === 'pit_fiend') continue;

    triggeredMonsters.push({ row: current.row, col: current.col, type: mTile.type });
    state.stats.monstersTriggered++;

    const attackCells = getMonsterLineCells(state, current.row, current.col, 'attack');
    for (const cell of attackCells) {
      // Check prisoners on cell (excluding anyone who already evaded or fell!)
      const victims = getPrisonersAt(state, cell.row, cell.col);
      for (const v of victims) {
        if (mTile.type === 'wax_eater') {
          allHits.push({
            prisonerId: v.id,
            monsterType: 'wax_eater',
            discardCount: 3,
            causesLightsOut: true,
            blockable: true,
            reason: `Struck by a Wax Eater`
          });
        } else if (mTile.type === 'keeper') {
          allHits.push({
            prisonerId: v.id,
            monsterType: 'keeper',
            discardCount: 1,
            causesLightsOut: false,
            blockable: false,
            reason: `Lashes out from a Keeper's maw`
          });
        } else if (mTile.type === 'pathless') {
          allHits.push({
            prisonerId: v.id,
            monsterType: 'pathless',
            discardCount: 5,
            causesLightsOut: true,
            blockable: false,
            reason: `Rent by The Pathless across the void`
          });
        }
      }

      // Chain reaction into another monster!
      const targetTile = state.board[cell.row][cell.col];
      if (targetTile && MONSTER_TYPES.has(targetTile.type) && targetTile.type !== 'pit_fiend') {
        // Official rule p. 16: If a Keeper is hit from behind, it does NOT cause a chain reaction
        if (targetTile.type === 'keeper' && targetTile.facing !== null && cell.dir === targetTile.facing) {
          continue;
        }
        const tKey = `${cell.row},${cell.col}`;
        if (!triggeredKeySet.has(tKey)) {
          triggeredKeySet.add(tKey);
          queue.push({ row: cell.row, col: cell.col, tile: targetTile });
        }
      }
    }
  }

  return { triggeredMonsters, allHits };
}

function drawTopTile(state) {
  if (state.drawStack.length === 0) {
    if (!state.finalFlickers) {
      state.finalFlickers = true;
      addLog(state, 'warning', 'The Draw Stack is empty! FINAL FLICKERS has begun!');
    }
    return null;
  }
  const tile = state.drawStack.pop();
  if (state.drawStack.length === 0 && !state.finalFlickers) {
    state.finalFlickers = true;
    addLog(state, 'warning', 'The last wax melts away — FINAL FLICKERS has begun!');
  }
  return tile;
}

function discardFromDrawStack(state, count) {
  const discarded = [];
  for (let i = 0; i < count; i++) {
    const tile = drawTopTile(state);
    if (!tile) break;
    // Check if an Omen is discarded? Official FAQ: Omens discarded as penalty are simply discarded (not placed),
    // though let's log clearly what was burned!
    recordDiscard(state, tile);
    discarded.push(tile.type);
  }
  return discarded;
}

// Check Win / Loss conditions
export function checkWinLoss(state) {
  if (state.phase === 'won' || state.phase === 'lost') return state.phase;

  // 1. WIN: All prisoners hold a key AND are on the exact same Gate tile
  const allHaveKeys = state.prisoners.every((p) => p.hasKey);
  if (allHaveKeys && state.prisoners.every((p) => !p.falling && p.row !== null)) {
    const first = state.prisoners[0];
    const tile = state.board[first.row][first.col];
    if (
      tile &&
      tile.type === 'gate' &&
      state.prisoners.every((p) => p.row === first.row && p.col === first.col)
    ) {
      state.phase = 'won';
      state.subphase = 'ended';
      state.pending = null;
      state.endReason = 'Every key turns in unison. The iron gate groans open, and you escape The Night Cage!';
      addLog(state, 'victory', state.endReason);
      return 'won';
    }
  }

  // 2. LOSS: No Gates remaining anywhere (on board or in draw stack)
  let gatesAvailable = 0;
  for (const t of state.drawStack) if (t.type === 'gate') gatesAvailable++;
  for (let r = 0; r < state.boardSize; r++) {
    for (let c = 0; c < state.boardSize; c++) {
      if (state.board[r][c]?.type === 'gate') gatesAvailable++;
    }
  }
  if (state.pending?.tile?.type === 'gate') gatesAvailable++;
  if (gatesAvailable === 0) {
    state.phase = 'lost';
    state.subphase = 'ended';
    state.pending = null;
    state.endReason = 'All four Gates have been swallowed by Darkness. There is no way out.';
    addLog(state, 'defeat', state.endReason);
    return 'lost';
  }

  // 3. LOSS: Not enough Keys available (held + on board + in draw stack + pending) for all prisoners
  let keysAvailable = state.prisoners.filter((p) => p.hasKey).length;
  for (const t of state.drawStack) if (t.hasKey) keysAvailable++;
  for (let r = 0; r < state.boardSize; r++) {
    for (let c = 0; c < state.boardSize; c++) {
      if (state.board[r][c]?.hasKey) keysAvailable++;
    }
  }
  if (state.pending?.tile?.hasKey) keysAvailable++;
  if (keysAvailable < state.prisoners.length) {
    state.phase = 'lost';
    state.subphase = 'ended';
    state.pending = null;
    state.endReason = `Too many Keys were lost to the Darkness (${keysAvailable} left for ${state.prisoners.length} prisoners).`;
    addLog(state, 'defeat', state.endReason);
    return 'lost';
  }

  return state.phase;
}

// Apply a single resolved hit (after block decision)
function applySingleHit(state, hit, blocked) {
  const p = state.prisoners[hit.prisonerId];
  let discardNum = hit.discardCount;
  if (blocked && hit.blockable && p.nerve >= 1) {
    p.nerve -= 1;
    discardNum = Math.max(0, discardNum - 1);
    addLog(state, 'nerve', `${p.name} spends 1 Nerve to BLOCK (${discardNum} tiles discarded instead of ${hit.discardCount}).`);
  }

  const burned = discardFromDrawStack(state, discardNum);
  const burnedText = burned.length > 0 ? burned.join(', ') : 'none (stack empty)';
  addLog(state, 'monster', `${p.name}: ${hit.reason}! Burned ${burned.length} tile(s): ${burnedText}.`);

  if (hit.causesLightsOut && !p.lightsOut) {
    p.lightsOut = true;
    state.stats.lightsOutCount++;
    addLog(state, 'lights_out', `${p.name}'s candle is snuffed — LIGHTS OUT!`);
  }
}

// Process a queue of hits: pause for block prompt if any hit is blockable and prisoner has Nerve
function processHitQueue(state, hits, continuation) {
  const remaining = [...hits];
  while (remaining.length > 0) {
    const next = remaining.shift();
    const p = state.prisoners[next.prisonerId];
    if (next.blockable && p.nerve >= 1 && state.drawStack.length > 0) {
      state.subphase = 'block_prompt';
      state.pending = {
        currentHit: next,
        remainingHits: remaining,
        continuation
      };
      return;
    }
    applySingleHit(state, next, false);
  }

  // All hits resolved — run continuation!
  runContinuation(state, continuation);
}

// Trigger Pit Fiend diagonal devastation
function resolvePitFiend(state, pfRow, pfCol, continuation) {
  addLog(state, 'monster', `A PIT FIEND tears open diagonal chasms from (${pfRow + 1}, ${pfCol + 1})!`);
  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const newlyFallen = [];

  // Convert Pit Fiend itself into a Pit
  const pfTile = state.board[pfRow][pfCol];
  if (pfTile) {
    recordDiscard(state, pfTile);
    state.board[pfRow][pfCol] = { id: `${pfTile.id}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
  }

  // Check if any prisoner was standing directly on Pit Fiend (e.g. from falling onto it)
  for (const p of getPrisonersAt(state, pfRow, pfCol)) {
    p.falling = true;
    newlyFallen.push({ prisonerId: p.id, pitRow: pfRow, pitCol: pfCol });
  }

  // Diagonal rays do NOT wrap around board edges (official rule p. 17)
  for (const [dr, dc] of diagDirs) {
    let r = pfRow + dr;
    let c = pfCol + dc;
    while (r >= 0 && r < state.boardSize && c >= 0 && c < state.boardSize) {
      const tile = state.board[r][c];
      if (tile && tile.type !== 'pit') {
        recordDiscard(state, tile);
        state.board[r][c] = { id: `${tile.id}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
        for (const p of getPrisonersAt(state, r, c)) {
          p.falling = true;
          newlyFallen.push({ prisonerId: p.id, pitRow: r, pitCol: c });
          addLog(state, 'fall', `${p.name} plummets into a Pit Fiend chasm!`);
        }
      }
      r += dr;
      c += dc;
    }
  }

  discardUnlitTiles(state);
  if (checkWinLoss(state) !== 'playing' && state.phase !== 'setup') return;

  if (newlyFallen.length > 0) {
    promptFallEdgeQueue(state, newlyFallen, continuation);
  } else {
    runContinuation(state, continuation);
  }
}

function promptFallEdgeQueue(state, fallQueue, continuation) {
  if (fallQueue.length === 0) {
    runContinuation(state, continuation);
    return;
  }
  const [current, ...rest] = fallQueue;
  state.subphase = 'choose_fall_edge';
  state.pending = {
    prisonerId: current.prisonerId,
    pitRow: current.pitRow,
    pitCol: current.pitCol,
    restQueue: rest,
    continuation
  };
}

// Start drawing & placing tiles for empty exits around `prisonerIdsToIlluminate`
function beginIllumination(state, prisonerIdsToIlluminate, afterIllumination) {
  discardUnlitTiles(state);
  if (state.phase === 'playing' && checkWinLoss(state) !== 'playing') return;

  // Check relighting too
  const relit = checkRelighting(state);
  const allPids = Array.from(new Set([...prisonerIdsToIlluminate, ...relit]));
  const targets = findEmptyExitsForPrisoners(state, allPids);

  if (targets.length === 0 || state.drawStack.length === 0) {
    runContinuation(state, afterIllumination);
    return;
  }

  // Draw next tile, auto-handling 1st Omen redraws!
  let drawn = null;
  while (true) {
    drawn = drawTopTile(state);
    if (!drawn) {
      runContinuation(state, afterIllumination);
      return;
    }
    if (drawn.type === 'omen') {
      state.omensRevealed++;
      if (state.omensRevealed === 1) {
        addLog(state, 'omen', 'THE FIRST OMEN tolls in the dark... Something colossal stirs. Redrawing a tile.');
        recordDiscard(state, drawn);
        continue;
      } else {
        addLog(state, 'omen', 'THE SECOND OMEN! Place it to anchor THE DIRGE!');
        break;
      }
    }
    break;
  }

  state.subphase = 'place_drawn';
  state.pending = {
    tile: drawn,
    validTargets: targets,
    prisonerIdsToIlluminate: allPids,
    afterIllumination
  };
}

function advanceTurn(state) {
  if (state.phase === 'setup') {
    const nextIdx = state.turnIndex + 1;
    if (nextIdx >= state.prisoners.length) {
      state.phase = 'playing';
      state.turnIndex = 0;
      state.subphase = 'choose_action';
      state.pending = null;
      addLog(state, 'system', 'All candles are lit. The labyrinth shifts around you — begin exploring!');
      if (checkWinLoss(state) !== 'playing') return;
      beginPrisonerTurn(state);
    } else {
      state.turnIndex = nextIdx;
      state.subphase = 'place_start';
      state.pending = null;
    }
    return;
  }

  // Playing phase turn advance
  if (checkWinLoss(state) !== 'playing') return;

  // If 4th prisoner was shared, rotate the 4th Prisoner marker after their turn
  const prevPrisoner = getActivePrisoner(state);
  if (prevPrisoner?.shared && state.activePlayerIds.length > 0) {
    state.sharedFourthHolderIdx = (state.sharedFourthHolderIdx + 1) % state.activePlayerIds.length;
  }

  state.stats.turnsTaken++;
  state.turnIndex = (state.turnIndex + 1) % state.prisoners.length;
  if (state.turnIndex === 0) state.round++;

  beginPrisonerTurn(state);
}

function beginPrisonerTurn(state) {
  if (checkWinLoss(state) !== 'playing') return;
  const p = getActivePrisoner(state);
  state.pending = null;

  if (p.falling) {
    if (state.drawStack.length === 0) {
      state.phase = 'lost';
      state.subphase = 'ended';
      state.endReason = `${p.name} fell into the void with no candlelight left to land upon — lost forever.`;
      addLog(state, 'defeat', state.endReason);
      return;
    }
    // Find valid empty spaces along p.fallAxis / p.fallLine
    const emptyCells = [];
    const fallbackCells = [];
    for (let i = 0; i < state.boardSize; i++) {
      const r = p.fallAxis === 'row' ? p.fallLine : i;
      const c = p.fallAxis === 'col' ? p.fallLine : i;
      if (!state.board[r][c]) {
        emptyCells.push({ row: r, col: c });
      } else if (state.board[r][c].type !== 'pit' && (getPrisonersAt(state, r, c).length === 0 || state.board[r][c].type === 'gate')) {
        fallbackCells.push({ row: r, col: c });
      }
    }
    state.subphase = 'fall_land';
    state.pending = {
      prisonerId: p.id,
      validSpaces: emptyCells.length > 0 ? emptyCells : fallbackCells,
      needsDraw: emptyCells.length > 0,
      drawnTile: null,
      chosenSpace: null
    };
    return;
  }

  state.subphase = 'choose_action';
}

function finishTurnOrFinalFlickers(state) {
  discardUnlitTiles(state);
  if (checkWinLoss(state) !== 'playing') return;

  if (state.finalFlickers) {
    // Check if there are any removable tiles on the board (Wait: rulebook says "remove one additional tile from anywhere on the board")
    const hasTile = state.board.some((row) => row.some((t) => t !== null));
    if (hasTile) {
      state.subphase = 'final_flicker_discard';
      state.pending = { prisonerId: state.turnIndex };
      return;
    }
  }
  advanceTurn(state);
}

function runContinuation(state, cont) {
  if (!cont) {
    finishTurnOrFinalFlickers(state);
    return;
  }

  switch (cont.type) {
    case 'setup_next': {
      advanceTurn(state);
      break;
    }
    case 'illuminate': {
      beginIllumination(state, cont.prisonerIds, cont.next);
      break;
    }
    case 'post_move': {
      discardUnlitTiles(state);
      const relit = checkRelighting(state);
      if (relit.length > 0 && state.drawStack.length > 0) {
        beginIllumination(state, relit, { type: 'post_move_check_nerve', prisonerId: cont.prisonerId });
        return;
      }
      runContinuation(state, { type: 'post_move_check_nerve', prisonerId: cont.prisonerId });
      break;
    }
    case 'post_move_check_nerve': {
      if (checkWinLoss(state) !== 'playing') return;
      const p = state.prisoners[cont.prisonerId];
      if (!p.falling && p.nerve >= 1) {
        state.subphase = 'post_move_nerve';
        state.pending = { prisonerId: p.id };
      } else {
        finishTurnOrFinalFlickers(state);
      }
      break;
    }
    case 'fall_then_turn': {
      // After landing from a fall and illuminating, take normal turn!
      discardUnlitTiles(state);
      if (checkWinLoss(state) !== 'playing') return;
      const p = state.prisoners[cont.prisonerId];
      if (p.falling) {
        finishTurnOrFinalFlickers(state);
      } else {
        state.subphase = 'choose_action';
        state.pending = null;
      }
      break;
    }
    case 'scramble': {
      // Prisoner landed on or charged a Monster — must scramble to an adjacent existing tile or draw into an adjacent empty space
      const p = state.prisoners[cont.prisonerId];
      const { monsterRow, monsterCol, afterScramble } = cont;
      // Turn the monster tile into a Pit (official rule p. 13 & p. 16)
      const mTile = state.board[monsterRow][monsterCol];
      if (mTile && mTile.type !== 'pit') {
        recordDiscard(state, mTile);
        state.board[monsterRow][monsterCol] = {
          id: `${mTile.id}_pit`,
          type: 'pit',
          rot: 0,
          crumbling: false,
          hasKey: false
        };
      }
      discardUnlitTiles(state);
      if (checkWinLoss(state) !== 'playing') return;

      const options = [];
      for (let dir = 0; dir < 4; dir++) {
        const [nr, nc] = stepCoord(monsterRow, monsterCol, dir, state.boardSize);
        const adjTile = state.board[nr][nc];
        if (!adjTile) {
          if (state.drawStack.length > 0) {
            options.push({ row: nr, col: nc, dir, isEmpty: true });
          }
        } else if (adjTile.type !== 'pit' && !MONSTER_TYPES.has(adjTile.type)) {
          const occ = getPrisonersAt(state, nr, nc);
          if (occ.length === 0 || adjTile.type === 'gate') {
            options.push({ row: nr, col: nc, dir, isEmpty: false });
          }
        }
      }

      if (options.length === 0) {
        // Nowhere to scramble -> fall into the pit!
        p.falling = true;
        addLog(state, 'fall', `${p.name} has nowhere to scramble and plunges into the pit!`);
        promptFallEdgeQueue(state, [{ prisonerId: p.id, pitRow: monsterRow, pitCol: monsterCol }], { type: 'end_turn' });
        return;
      }

      state.subphase = 'scramble';
      state.pending = {
        prisonerId: p.id,
        fromRow: monsterRow,
        fromCol: monsterCol,
        options,
        drawnTile: null,
        chosenOption: null,
        afterScramble: afterScramble || { type: 'post_move', prisonerId: p.id }
      };
      break;
    }
    case 'end_turn': {
      finishTurnOrFinalFlickers(state);
      break;
    }
    default: {
      finishTurnOrFinalFlickers(state);
    }
  }
}

// Compute legal actions for UI display and server validation
export function getLegalActions(state) {
  if (state.phase !== 'playing' || state.subphase !== 'choose_action') return null;
  const p = getActivePrisoner(state);
  if (!p || p.falling || p.row === null) return null;

  const curTile = state.board[p.row][p.col];
  const exits = getTileExits(curTile);

  const moves = [];
  const charges = [];
  const pitJumps = [];
  const lightsOutMoves = [];
  const keyPassTargets = [];

  for (const dir of exits) {
    const [nr, nc] = stepCoord(p.row, p.col, dir, state.boardSize);
    const targetTile = state.board[nr][nc];

    if (!targetTile) {
      if (p.lightsOut && state.drawStack.length > 0) {
        lightsOutMoves.push({ row: nr, col: nc, dir });
      }
      continue;
    }

    if (targetTile.type === 'pit') {
      pitJumps.push({ row: nr, col: nc, dir });
      continue;
    }

    // Check passage connection into targetTile
    const targetExits = getTileExits(targetTile);
    if (!targetExits.includes(oppositeDir(dir))) continue;

    // Check Pass Key to adjacent connected prisoner
    const occ = getPrisonersAt(state, nr, nc);
    if (p.hasKey) {
      for (const other of occ) {
        if (!other.hasKey) keyPassTargets.push({ prisonerId: other.id, name: other.name });
      }
    }

    // Check Monsters
    if (MONSTER_TYPES.has(targetTile.type)) {
      if (targetTile.type === 'keeper' && targetTile.facing !== null && dir === targetTile.facing) {
        // Safe rear approach to Keeper!
        moves.push({ row: nr, col: nc, dir, isKeeperRear: true });
      } else if (p.nerve >= 1) {
        charges.push({ row: nr, col: nc, dir, monsterType: targetTile.type });
      }
      continue;
    }

    // Normal passage / Key / Gate
    if (occ.length === 0 || targetTile.type === 'gate') {
      moves.push({ row: nr, col: nc, dir });
    }
  }

  // Also allow passing key if on same Gate tile!
  if (p.hasKey && curTile?.type === 'gate') {
    for (const other of getPrisonersAt(state, p.row, p.col)) {
      if (other.id !== p.id && !other.hasKey && !keyPassTargets.some((k) => k.prisonerId === other.id)) {
        keyPassTargets.push({ prisonerId: other.id, name: other.name });
      }
    }
  }

  const canStay = !p.lightsOut || p.nerve >= 1 || (moves.length === 0 && lightsOutMoves.length === 0 && pitJumps.length === 0 && charges.length === 0);

  return {
    prisonerId: p.id,
    moves,
    charges,
    pitJumps,
    lightsOutMoves,
    keyPassTargets,
    canStay,
    stayCostsNerve: p.lightsOut && p.nerve >= 1
  };
}

// =========================================================================
// MAIN ACTION DISPATCHER (Authoritative server reducer)
// =========================================================================
export function applyAction(state, playerId, action) {
  if (state.phase === 'won' || state.phase === 'lost') {
    return { ok: false, error: 'Game has already ended.' };
  }

  // Determine which prisoner is expected to act right now
  let actingPrisonerId = state.turnIndex;
  if (state.subphase === 'block_prompt' && state.pending?.currentHit) {
    actingPrisonerId = state.pending.currentHit.prisonerId;
  } else if (state.subphase === 'choose_fall_edge' && state.pending) {
    actingPrisonerId = state.pending.prisonerId;
  }

  if (playerId !== '__system__' && !isControlledBy(state, playerId, actingPrisonerId)) {
    return { ok: false, error: 'It is not your Prisoner’s turn to act.' };
  }

  const p = state.prisoners[actingPrisonerId];

  // -----------------------------------------------------------------------
  // 1. SETUP: PLACE START TILE
  // -----------------------------------------------------------------------
  if (state.phase === 'setup' && state.subphase === 'place_start' && action.type === 'place_start') {
    const { row, col, rot } = action;
    if (row < 0 || row >= state.boardSize || col < 0 || col >= state.boardSize) {
      return { ok: false, error: 'Out of bounds.' };
    }
    if (state.board[row][col]) {
      return { ok: false, error: 'Space is already occupied.' };
    }
    const startTile = {
      id: `start_${p.id}`,
      type: 'start',
      rot: ((rot || 0) % 4 + 4) % 4,
      crumbling: true,
      hasKey: false
    };
    state.board[row][col] = startTile;
    p.row = row;
    p.col = col;
    p.placedStart = true;

    addLog(state, 'move', `${p.name} lights their candle at (${row + 1}, ${col + 1}).`);
    beginIllumination(state, [p.id], { type: 'setup_next' });
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 2. PLACE DRAWN TILE (Illumination)
  // -----------------------------------------------------------------------
  if (state.subphase === 'place_drawn' && action.type === 'place_drawn') {
    const { row, col, rot } = action;
    const pend = state.pending;
    const target = pend.validTargets.find((t) => t.row === row && t.col === col);
    if (!target) {
      return { ok: false, error: 'Must place tile on an illuminated open exit.' };
    }

    const tile = { ...pend.tile, rot: ((rot || 0) % 4 + 4) % 4 };
    const exits = getTileExits(tile);
    if (!exits.includes(target.requiredExit)) {
      return { ok: false, error: 'Tile rotation must connect to the illuminated passage.' };
    }

    // Official Keeper rule: Mouth always faces the placing Prisoner!
    if (tile.type === 'keeper') {
      tile.facing = target.requiredExit;
    }

    state.board[row][col] = tile;
    state.pending = null;
    addLog(state, 'reveal', `${p.name} illuminates a ${formatTileName(tile.type)} at (${row + 1}, ${col + 1}).`);

    // Handle special immediate triggers on placement!
    if (tile.type === 'pit_fiend') {
      resolvePitFiend(state, row, col, {
        type: 'illuminate',
        prisonerIds: pend.prisonerIdsToIlluminate,
        next: pend.afterIllumination
      });
      return { ok: true };
    }

    if (tile.type === 'omen') {
      // 2nd Omen placed -> summon THE DIRGE!
      state.dirgeSummoned = true;
      state.subphase = 'place_dirge';
      state.pending = {
        omenRow: row,
        omenCol: col,
        continuation: {
          type: 'illuminate',
          prisonerIds: pend.prisonerIdsToIlluminate,
          next: pend.afterIllumination
        }
      };
      return { ok: true };
    }

    beginIllumination(state, pend.prisonerIdsToIlluminate, pend.afterIllumination);
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 3. PLACE THE DIRGE (9-cell boss monolith overlapping 2nd Omen)
  // -----------------------------------------------------------------------
  if (state.subphase === 'place_dirge' && action.type === 'place_dirge') {
    const { anchorRow, anchorCol, rot } = action;
    const pend = state.pending;
    const relCells = getRotatedDirgeCells(rot || 0);
    const absCells = relCells.map(([dr, dc]) => [anchorRow + dr, anchorCol + dc]);

    // Validate inside board bounds and overlapping omen
    const inBounds = absCells.every(([r, c]) => r >= 0 && r < state.boardSize && c >= 0 && c < state.boardSize);
    const coversOmen = absCells.some(([r, c]) => r === pend.omenRow && c === pend.omenCol);
    if (!inBounds || !coversOmen) {
      return { ok: false, error: 'The Dirge must fit inside the board and overlap the Omen tile.' };
    }

    const dirgePitId = `dirge_${state.dirgePitCounter++}`;
    const hits = [];
    const fallen = [];

    for (const [r, c] of absCells) {
      const existing = state.board[r][c];
      if (existing) recordDiscard(state, existing);
      const victims = getPrisonersAt(state, r, c);
      for (const v of victims) {
        v.falling = true;
        hits.push({
          prisonerId: v.id,
          monsterType: 'dirge',
          discardCount: 3,
          causesLightsOut: true,
          blockable: true,
          reason: 'Swallowed beneath THE DIRGE'
        });
        fallen.push({ prisonerId: v.id, pitRow: r, pitCol: c });
      }
      state.board[r][c] = {
        id: `${dirgePitId}_${r}_${c}`,
        type: 'pit',
        rot: 0,
        crumbling: false,
        hasKey: false,
        dirgePitId
      };
    }

    state.pending = null;
    addLog(state, 'monster', `THE DIRGE crashes into the labyrinth, leaving a 9-space abyss!`);

    const afterHits = fallen.length > 0
      ? { type: 'prompt_falls_internal', fallen, next: pend.continuation }
      : pend.continuation;

    if (hits.length > 0) {
      processHitQueue(state, hits, afterHits);
    } else if (fallen.length > 0) {
      promptFallEdgeQueue(state, fallen, pend.continuation);
    } else {
      discardUnlitTiles(state);
      runContinuation(state, pend.continuation);
    }
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 4. BLOCK PROMPT (Spend 1 Nerve to reduce 3-tile discard to 2)
  // -----------------------------------------------------------------------
  if (state.subphase === 'block_prompt' && action.type === 'resolve_block') {
    const pend = state.pending;
    applySingleHit(state, pend.currentHit, Boolean(action.block));
    state.pending = null;

    if (pend.remainingHits.length > 0) {
      processHitQueue(state, pend.remainingHits, pend.continuation);
    } else if (pend.continuation?.type === 'prompt_falls_internal') {
      promptFallEdgeQueue(state, pend.continuation.fallen, pend.continuation.next);
    } else {
      runContinuation(state, pend.continuation);
    }
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 5. CHOOSE FALL EDGE (Row or Column after falling into Pit)
  // -----------------------------------------------------------------------
  if (state.subphase === 'choose_fall_edge' && action.type === 'choose_fall_edge') {
    const { axis } = action; // 'row' | 'col'
    if (axis !== 'row' && axis !== 'col') {
      return { ok: false, error: 'Choose row or col edge.' };
    }
    const pend = state.pending;
    p.falling = true;
    p.fallAxis = axis;
    p.fallLine = axis === 'row' ? pend.pitRow : pend.pitCol;
    p.row = null;
    p.col = null;

    addLog(state, 'fall', `${p.name} falls along ${axis === 'row' ? `Row ${p.fallLine + 1}` : `Column ${String.fromCharCode(65 + p.fallLine)}`}.`);
    discardUnlitTiles(state);
    state.pending = null;

    if (pend.restQueue && pend.restQueue.length > 0) {
      promptFallEdgeQueue(state, pend.restQueue, pend.continuation);
    } else {
      runContinuation(state, pend.continuation);
    }
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 6. FALL LANDING (Start of Falling Prisoner's turn)
  // -----------------------------------------------------------------------
  if (state.subphase === 'fall_land') {
    const pend = state.pending;
    if (action.type === 'fall_select_space' && !pend.chosenSpace) {
      const { row, col } = action;
      const valid = pend.validSpaces.some((s) => s.row === row && s.col === col);
      if (!valid) return { ok: false, error: 'Must land on an open space along your fall line.' };

      if (!pend.needsDraw) {
        // Rare case: no empty spaces on line -> land on existing tile
        p.falling = false;
        p.fallAxis = null;
        p.fallLine = null;
        p.row = row;
        p.col = col;
        state.pending = null;
        collectKeyIfPresent(state, p, row, col);
        addLog(state, 'fall', `${p.name} lands safely at (${row + 1}, ${col + 1}).`);
        beginIllumination(state, [p.id], { type: 'fall_then_turn', prisonerId: p.id });
        return { ok: true };
      }

      // Draw a tile to land on (handle 1st Omen)
      let drawn = null;
      while (true) {
        drawn = drawTopTile(state);
        if (!drawn) {
          state.phase = 'lost';
          state.subphase = 'ended';
          state.endReason = `${p.name} ran out of candlelight while falling.`;
          return { ok: true };
        }
        if (drawn.type === 'omen') {
          state.omensRevealed++;
          if (state.omensRevealed === 1) {
            addLog(state, 'omen', 'THE FIRST OMEN tolls as a prisoner falls... Redrawing.');
            recordDiscard(state, drawn);
            continue;
          }
          break;
        }
        break;
      }

      pend.chosenSpace = { row, col };
      pend.drawnTile = drawn;
      return { ok: true };
    }

    if (action.type === 'fall_confirm_tile' && pend.chosenSpace && pend.drawnTile) {
      const { row, col } = pend.chosenSpace;
      const tile = { ...pend.drawnTile, rot: ((action.rot || 0) % 4 + 4) % 4 };
      if (tile.type === 'keeper') tile.facing = 0;

      state.board[row][col] = tile;
      p.falling = false;
      p.fallAxis = null;
      p.fallLine = null;
      p.row = row;
      p.col = col;
      state.pending = null;

      addLog(state, 'fall', `${p.name} lands on a ${formatTileName(tile.type)} at (${row + 1}, ${col + 1}).`);

      if (tile.type === 'pit_fiend') {
        resolvePitFiend(state, row, col, { type: 'end_turn' });
        return { ok: true };
      }

      if (tile.type === 'omen') {
        state.dirgeSummoned = true;
        state.subphase = 'place_dirge';
        state.pending = {
          omenRow: row,
          omenCol: col,
          continuation: { type: 'fall_then_turn', prisonerId: p.id }
        };
        return { ok: true };
      }

      if (MONSTER_TYPES.has(tile.type)) {
        // Landed on Wax Eater / Keeper / Pathless!
        if (tile.type === 'keeper' && !p.hasKey) {
          p.hasKey = true;
          tile.hasKey = false;
          state.stats.keysCollected++;
          addLog(state, 'key', `${p.name} rips a Key from the Keeper as they crash onto it!`);
        }
        const directHit = {
          prisonerId: p.id,
          monsterType: tile.type,
          discardCount: tile.type === 'pathless' ? 5 : 3,
          causesLightsOut: true,
          blockable: tile.type !== 'pathless',
          reason: `Fell directly onto a ${formatTileName(tile.type)}`
        };
        const { allHits } = resolveTriggeredMonsterChain(state, [{ row, col, tile }], [directHit]);
        // Filter duplicate hit on p from the same monster
        const dedupHits = dedupeHitsForSameLand(allHits, p.id, tile.type);
        processHitQueue(state, dedupHits, {
          type: 'scramble',
          prisonerId: p.id,
          monsterRow: row,
          monsterCol: col,
          afterScramble: { type: 'fall_then_turn', prisonerId: p.id }
        });
        return { ok: true };
      }

      collectKeyIfPresent(state, p, row, col);
      if (checkWinLoss(state) !== 'playing') return { ok: true };

      if (!p.lightsOut) {
        beginIllumination(state, [p.id], { type: 'fall_then_turn', prisonerId: p.id });
      } else {
        const relit = checkRelighting(state);
        if (relit.length > 0) {
          beginIllumination(state, relit, { type: 'fall_then_turn', prisonerId: p.id });
        } else {
          state.subphase = 'choose_action';
        }
      }
      return { ok: true };
    }
  }

  // -----------------------------------------------------------------------
  // 7. CHOOSE ACTION (Move / Charge / Jump Pit / Lights Out Move / Stay / Pass Key)
  // -----------------------------------------------------------------------
  if (state.subphase === 'choose_action') {
    const legal = getLegalActions(state);

    // Free action: Pass Key
    if (action.type === 'pass_key') {
      const valid = legal.keyPassTargets.some((t) => t.prisonerId === action.targetPrisonerId);
      if (!valid) return { ok: false, error: 'Cannot pass key to that prisoner.' };
      const targetP = state.prisoners[action.targetPrisonerId];
      p.hasKey = false;
      targetP.hasKey = true;
      addLog(state, 'key', `${p.name} hands their Key to ${targetP.name}.`);
      checkWinLoss(state);
      return { ok: true };
    }

    // MOVE onto existing tile
    if (action.type === 'move') {
      const moveOpt = legal.moves.find((m) => m.row === action.row && m.col === action.col);
      if (!moveOpt) return { ok: false, error: 'Illegal move.' };

      const oldR = p.row;
      const oldC = p.col;
      const oldTile = state.board[oldR][oldC];
      const targetTile = state.board[moveOpt.row][moveOpt.col];

      // Determine monsters triggered BEFORE removing unlit tiles (seeing old pos!)
      const monstersBefore = getMonstersSeeingCell(state, oldR, oldC);

      // Crumbling tile becomes Pit as prisoner leaves
      if (oldTile && oldTile.crumbling) {
        recordDiscard(state, oldTile);
        state.board[oldR][oldC] = {
          id: `${oldTile.id}_pit`,
          type: 'pit',
          rot: 0,
          crumbling: false,
          hasKey: false
        };
        addLog(state, 'crumble', `The floor behind ${p.name} collapses into a Pit!`);
      }

      // Move prisoner
      p.row = moveOpt.row;
      p.col = moveOpt.col;
      addLog(state, 'move', `${p.name} moves to (${p.row + 1}, ${p.col + 1}).`);

      // Safe Keeper rear kill -> collect key & turn Keeper into Pit!
      if (moveOpt.isKeeperRear && targetTile?.type === 'keeper') {
        if (!p.hasKey) {
          p.hasKey = true;
          targetTile.hasKey = false;
          state.stats.keysCollected++;
          addLog(state, 'key', `${p.name} slips behind the Keeper and claims its Key!`);
        } else {
          addLog(state, 'move', `${p.name} slips behind the Keeper (already carrying a Key).`);
        }
        // Check triggers from monstersBefore
        const { allHits } = resolveTriggeredMonsterChain(state, monstersBefore);
        // Keeper turns into a Pit once its key is collected -> prisoner scrambles!
        if (!targetTile.hasKey) {
          processHitQueue(state, allHits, {
            type: 'scramble',
            prisonerId: p.id,
            monsterRow: p.row,
            monsterCol: p.col,
            afterScramble: { type: 'post_move', prisonerId: p.id }
          });
          return { ok: true };
        }
      }

      collectKeyIfPresent(state, p, p.row, p.col);

      // Also check monsters seeing the NEW cell
      const monstersAfter = getMonstersSeeingCell(state, p.row, p.col);
      const combinedTriggers = [...monstersBefore, ...monstersAfter];

      const { allHits } = resolveTriggeredMonsterChain(state, combinedTriggers);

      // Check win immediately if no hits stopped us? Wait: if moving onto Gate triggers monster that hits someone, resolve hits first
      const cont = {
        type: 'illuminate',
        prisonerIds: p.lightsOut ? [] : [p.id],
        next: { type: 'post_move', prisonerId: p.id }
      };

      if (allHits.length > 0) {
        processHitQueue(state, allHits, cont);
      } else {
        discardUnlitTiles(state);
        if (checkWinLoss(state) !== 'playing') return { ok: true };
        beginIllumination(state, p.lightsOut ? [] : [p.id], { type: 'post_move', prisonerId: p.id });
      }
      return { ok: true };
    }

    // JUMP INTO ADJACENT PIT
    if (action.type === 'jump_pit') {
      const pitOpt = legal.pitJumps.find((m) => m.row === action.row && m.col === action.col);
      if (!pitOpt) return { ok: false, error: 'Cannot jump into that Pit.' };

      const oldR = p.row;
      const oldC = p.col;
      const oldTile = state.board[oldR][oldC];
      const monstersBefore = getMonstersSeeingCell(state, oldR, oldC);

      if (oldTile && oldTile.crumbling) {
        recordDiscard(state, oldTile);
        state.board[oldR][oldC] = { id: `${oldTile.id}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
      }

      // Falling evades monster strike on self, but STILL triggers monsters for teammates!
      p.falling = true;
      p.row = null;
      p.col = null;
      addLog(state, 'fall', `${p.name} leaps into the Pit at (${pitOpt.row + 1}, ${pitOpt.col + 1})!`);

      const { allHits } = resolveTriggeredMonsterChain(state, monstersBefore);
      const nextStep = { type: 'prompt_falls_internal', fallen: [{ prisonerId: p.id, pitRow: pitOpt.row, pitCol: pitOpt.col }], next: { type: 'end_turn' } };

      if (allHits.length > 0) {
        processHitQueue(state, allHits, nextStep);
      } else {
        promptFallEdgeQueue(state, [{ prisonerId: p.id, pitRow: pitOpt.row, pitCol: pitOpt.col }], { type: 'end_turn' });
      }
      return { ok: true };
    }

    // CHARGE onto Monster (costs 1 Nerve)
    if (action.type === 'charge') {
      const chargeOpt = legal.charges.find((m) => m.row === action.row && m.col === action.col);
      if (!chargeOpt) return { ok: false, error: 'Cannot charge that space.' };

      p.nerve -= 1;
      const oldR = p.row;
      const oldC = p.col;
      const oldTile = state.board[oldR][oldC];
      const monstersBefore = getMonstersSeeingCell(state, oldR, oldC);
      const targetTile = state.board[chargeOpt.row][chargeOpt.col];

      if (oldTile && oldTile.crumbling) {
        recordDiscard(state, oldTile);
        state.board[oldR][oldC] = { id: `${oldTile.id}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
      }

      p.row = chargeOpt.row;
      p.col = chargeOpt.col;
      addLog(state, 'nerve', `${p.name} spends 1 Nerve to CHARGE the ${formatTileName(targetTile.type)}!`);

      if (targetTile.type === 'keeper' && !p.hasKey) {
        p.hasKey = true;
        targetTile.hasKey = false;
        state.stats.keysCollected++;
        addLog(state, 'key', `${p.name} seizes the Keeper's Key mid-charge!`);
      }

      const directHit = {
        prisonerId: p.id,
        monsterType: targetTile.type,
        discardCount: targetTile.type === 'pathless' ? 5 : 3,
        causesLightsOut: true,
        blockable: targetTile.type !== 'pathless',
        reason: `Charged into a ${formatTileName(targetTile.type)}`
      };

      const { allHits } = resolveTriggeredMonsterChain(state, [...monstersBefore, { row: p.row, col: p.col, tile: targetTile }], [directHit]);
      const dedupHits = dedupeHitsForSameLand(allHits, p.id, targetTile.type);

      processHitQueue(state, dedupHits, {
        type: 'scramble',
        prisonerId: p.id,
        monsterRow: p.row,
        monsterCol: p.col,
        afterScramble: { type: 'post_move', prisonerId: p.id }
      });
      return { ok: true };
    }

    // LIGHTS OUT BLIND MOVE (into empty connected space)
    if (action.type === 'lights_out_move_start') {
      const loOpt = legal.lightsOutMoves.find((m) => m.row === action.row && m.col === action.col);
      if (!loOpt) return { ok: false, error: 'Cannot move blindly there.' };

      let drawn = null;
      while (true) {
        drawn = drawTopTile(state);
        if (!drawn) return { ok: false, error: 'No tiles left in the Draw Stack.' };
        if (drawn.type === 'omen') {
          state.omensRevealed++;
          if (state.omensRevealed === 1) {
            addLog(state, 'omen', 'THE FIRST OMEN rings in the dark as you grope forward... Redrawing.');
            recordDiscard(state, drawn);
            continue;
          }
          break;
        }
        break;
      }

      state.subphase = 'lights_out_move';
      state.pending = {
        prisonerId: p.id,
        targetRow: loOpt.row,
        targetCol: loOpt.col,
        requiredExit: oppositeDir(loOpt.dir),
        tile: drawn
      };
      return { ok: true };
    }

    // STAY
    if (action.type === 'stay') {
      if (!legal.canStay) return { ok: false, error: 'Cannot Stay while Lights Out without Nerve.' };

      if (p.lightsOut) {
        if (p.nerve >= 1) {
          p.nerve -= 1;
          addLog(state, 'nerve', `${p.name} spends 1 Nerve to steady themselves and STAY in the dark.`);
        } else {
          addLog(state, 'move', `${p.name} has nowhere to move and braces in the dark.`);
        }
      } else {
        if (p.nerve < 2) p.nerve += 1;
        addLog(state, 'move', `${p.name} STAYS put (+1 Nerve, now ${p.nerve}).`);
      }

      const curTile = state.board[p.row][p.col];
      const willCrumble = Boolean(curTile && curTile.crumbling);

      // Staying burns 1 tile from Draw Stack face-up
      const burned = drawTopTile(state);
      if (burned && MONSTER_TYPES.has(burned.type)) {
        // Official rule p. 9: If Stay discard is a Monster, MUST swap with a connected tile!
        const swapTargets = [];
        for (const dir of getTileExits(curTile)) {
          const [nr, nc] = stepCoord(p.row, p.col, dir, state.boardSize);
          const adj = state.board[nr][nc];
          if (adj && adj.type !== 'pit' && getPrisonersAt(state, nr, nc).length === 0) {
            swapTargets.push({ row: nr, col: nc, dir });
          }
        }
        if (swapTargets.length > 0) {
          addLog(state, 'monster', `Staying drew a ${formatTileName(burned.type)}! You must swap it onto a connected passage.`);
          state.subphase = 'stay_monster_swap';
          state.pending = {
            prisonerId: p.id,
            tile: burned,
            swapTargets,
            willCrumble
          };
          return { ok: true };
        }
      }

      if (burned) {
        recordDiscard(state, burned);
        addLog(state, 'reveal', `Staying burned a ${formatTileName(burned.type)} from the candle stack.`);
      }

      resolveStayCrumble(state, p, willCrumble);
      return { ok: true };
    }
  }

  // -----------------------------------------------------------------------
  // 8. LIGHTS OUT MOVE CONFIRMATION
  // -----------------------------------------------------------------------
  if (state.subphase === 'lights_out_move' && action.type === 'confirm_lights_out_move') {
    const pend = state.pending;
    const tile = { ...pend.tile, rot: ((action.rot || 0) % 4 + 4) % 4 };
    if (!getTileExits(tile).includes(pend.requiredExit)) {
      return { ok: false, error: 'Tile must connect back to the passage you came from.' };
    }
    if (tile.type === 'keeper') tile.facing = pend.requiredExit;

    const oldR = p.row;
    const oldC = p.col;
    const oldTile = state.board[oldR][oldC];
    const monstersBefore = getMonstersSeeingCell(state, oldR, oldC);

    if (oldTile && oldTile.crumbling) {
      recordDiscard(state, oldTile);
      state.board[oldR][oldC] = { id: `${oldTile.id}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
    }

    state.board[pend.targetRow][pend.targetCol] = tile;
    p.row = pend.targetRow;
    p.col = pend.targetCol;
    state.pending = null;

    addLog(state, 'move', `${p.name} stumbles blindly onto a ${formatTileName(tile.type)} at (${p.row + 1}, ${p.col + 1}).`);

    if (tile.type === 'pit_fiend') {
      resolvePitFiend(state, p.row, p.col, { type: 'end_turn' });
      return { ok: true };
    }

    if (tile.type === 'omen') {
      state.dirgeSummoned = true;
      state.subphase = 'place_dirge';
      state.pending = {
        omenRow: p.row,
        omenCol: p.col,
        continuation: { type: 'post_move', prisonerId: p.id }
      };
      return { ok: true };
    }

    if (MONSTER_TYPES.has(tile.type)) {
      if (tile.type === 'keeper' && !p.hasKey) {
        p.hasKey = true;
        tile.hasKey = false;
        state.stats.keysCollected++;
        addLog(state, 'key', `${p.name} grabs the Keeper's Key in the pitch black!`);
      }
      const directHit = {
        prisonerId: p.id,
        monsterType: tile.type,
        discardCount: tile.type === 'pathless' ? 5 : 3,
        causesLightsOut: true,
        blockable: tile.type !== 'pathless',
        reason: `Stumbled blindly into a ${formatTileName(tile.type)}`
      };
      const { allHits } = resolveTriggeredMonsterChain(state, [...monstersBefore, { row: p.row, col: p.col, tile }], [directHit]);
      const dedupHits = dedupeHitsForSameLand(allHits, p.id, tile.type);
      processHitQueue(state, dedupHits, {
        type: 'scramble',
        prisonerId: p.id,
        monsterRow: p.row,
        monsterCol: p.col,
        afterScramble: { type: 'post_move', prisonerId: p.id }
      });
      return { ok: true };
    }

    collectKeyIfPresent(state, p, p.row, p.col);
    const monstersAfter = getMonstersSeeingCell(state, p.row, p.col);
    const { allHits } = resolveTriggeredMonsterChain(state, [...monstersBefore, ...monstersAfter]);
    if (allHits.length > 0) {
      processHitQueue(state, allHits, { type: 'post_move', prisonerId: p.id });
    } else {
      runContinuation(state, { type: 'post_move', prisonerId: p.id });
    }
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 9. STAY MONSTER SWAP
  // -----------------------------------------------------------------------
  if (state.subphase === 'stay_monster_swap' && action.type === 'confirm_stay_swap') {
    const pend = state.pending;
    const target = pend.swapTargets.find((t) => t.row === action.row && t.col === action.col);
    if (!target) return { ok: false, error: 'Choose one of your connected tiles to swap.' };

    const replaced = state.board[target.row][target.col];
    if (replaced) recordDiscard(state, replaced);

    const mTile = { ...pend.tile, rot: 0 };
    if (mTile.type === 'keeper') mTile.facing = oppositeDir(target.dir);
    state.board[target.row][target.col] = mTile;
    state.pending = null;

    addLog(state, 'monster', `A ${formatTileName(mTile.type)} creeps into (${target.row + 1}, ${target.col + 1})!`);

    if (mTile.type === 'pit_fiend') {
      resolvePitFiend(state, target.row, target.col, { type: 'end_turn' });
      return { ok: true };
    }

    resolveStayCrumble(state, p, pend.willCrumble);
    return { ok: true };
  }

  // -----------------------------------------------------------------------
  // 10. SCRAMBLE (After landing on or charging a Monster)
  // -----------------------------------------------------------------------
  if (state.subphase === 'scramble') {
    const pend = state.pending;
    if (action.type === 'scramble_choose' && !pend.chosenOption) {
      const opt = pend.options.find((o) => o.row === action.row && o.col === action.col);
      if (!opt) return { ok: false, error: 'Invalid scramble space.' };

      if (!opt.isEmpty) {
        p.row = opt.row;
        p.col = opt.col;
        state.pending = null;
        collectKeyIfPresent(state, p, p.row, p.col);
        addLog(state, 'move', `${p.name} scrambles onto (${p.row + 1}, ${p.col + 1}).`);
        runContinuation(state, pend.afterScramble);
        return { ok: true };
      }

      // Draw a tile for the empty scramble space
      let drawn = null;
      while (true) {
        drawn = drawTopTile(state);
        if (!drawn) {
          p.falling = true;
          state.pending = null;
          promptFallEdgeQueue(state, [{ prisonerId: p.id, pitRow: pend.fromRow, pitCol: pend.fromCol }], { type: 'end_turn' });
          return { ok: true };
        }
        if (drawn.type === 'omen') {
          state.omensRevealed++;
          if (state.omensRevealed === 1) {
            recordDiscard(state, drawn);
            continue;
          }
          break;
        }
        break;
      }

      pend.chosenOption = opt;
      pend.drawnTile = drawn;
      return { ok: true };
    }

    if (action.type === 'scramble_confirm_tile' && pend.chosenOption && pend.drawnTile) {
      const opt = pend.chosenOption;
      const tile = { ...pend.drawnTile, rot: ((action.rot || 0) % 4 + 4) % 4 };
      const reqExit = oppositeDir(opt.dir);
      if (!getTileExits(tile).includes(reqExit)) {
        return { ok: false, error: 'Tile must connect to where you scrambled from.' };
      }
      if (tile.type === 'keeper') tile.facing = reqExit;

      state.board[opt.row][opt.col] = tile;
      p.row = opt.row;
      p.col = opt.col;
      state.pending = null;

      addLog(state, 'move', `${p.name} scrambles onto a ${formatTileName(tile.type)} at (${p.row + 1}, ${p.col + 1}).`);

      if (tile.type === 'pit_fiend') {
        resolvePitFiend(state, p.row, p.col, { type: 'end_turn' });
        return { ok: true };
      }
      if (tile.type === 'omen') {
        state.dirgeSummoned = true;
        state.subphase = 'place_dirge';
        state.pending = { omenRow: p.row, omenCol: p.col, continuation: pend.afterScramble };
        return { ok: true };
      }
      if (MONSTER_TYPES.has(tile.type)) {
        // Scrambled straight into ANOTHER monster!
        const directHit = {
          prisonerId: p.id,
          monsterType: tile.type,
          discardCount: tile.type === 'pathless' ? 5 : 3,
          causesLightsOut: true,
          blockable: tile.type !== 'pathless',
          reason: `Scrambled directly into a ${formatTileName(tile.type)}`
        };
        const { allHits } = resolveTriggeredMonsterChain(state, [{ row: p.row, col: p.col, tile }], [directHit]);
        const dedupHits = dedupeHitsForSameLand(allHits, p.id, tile.type);
        processHitQueue(state, dedupHits, {
          type: 'scramble',
          prisonerId: p.id,
          monsterRow: p.row,
          monsterCol: p.col,
          afterScramble: pend.afterScramble
        });
        return { ok: true };
      }

      collectKeyIfPresent(state, p, p.row, p.col);
      runContinuation(state, pend.afterScramble);
      return { ok: true };
    }
  }

  // -----------------------------------------------------------------------
  // 11. POST-MOVE NERVE (Move Again or End Turn)
  // -----------------------------------------------------------------------
  if (state.subphase === 'post_move_nerve') {
    if (action.type === 'spend_nerve_move_again') {
      if (p.nerve < 1) return { ok: false, error: 'Not enough Nerve.' };
      p.nerve -= 1;
      state.pending = null;
      state.subphase = 'choose_action';
      addLog(state, 'nerve', `${p.name} spends 1 Nerve to MOVE AGAIN!`);
      return { ok: true };
    }
    if (action.type === 'end_turn') {
      state.pending = null;
      finishTurnOrFinalFlickers(state);
      return { ok: true };
    }
  }

  // -----------------------------------------------------------------------
  // 12. FINAL FLICKERS DISCARD OR SUSTAIN
  // -----------------------------------------------------------------------
  if (state.subphase === 'final_flicker_discard') {
    if (action.type === 'sustain_nerve') {
      if (p.nerve < 1) return { ok: false, error: 'Not enough Nerve to Sustain.' };
      p.nerve -= 1;
      state.pending = null;
      addLog(state, 'nerve', `${p.name} spends 1 Nerve to SUSTAIN the flickering light!`);
      advanceTurn(state);
      return { ok: true };
    }
    if (action.type === 'final_flicker_remove') {
      const { row, col } = action;
      const tile = state.board[row]?.[col];
      if (!tile) return { ok: false, error: 'Select a tile on the board to extinguish.' };

      // Cannot directly delete a tile underneath a Prisoner unless no other tile exists
      const occupied = getPrisonersAt(state, row, col).length > 0;
      const hasUnoccupiedTile = state.board.some((rArr, rr) =>
        rArr.some((t, cc) => t !== null && getPrisonersAt(state, rr, cc).length === 0)
      );
      if (occupied && hasUnoccupiedTile) {
        return { ok: false, error: 'Choose an unoccupied tile to extinguish first.' };
      }

      if (tile.dirgePitId) {
        // Removing a Dirge chasm removes the whole chasm
        const did = tile.dirgePitId;
        for (let r = 0; r < state.boardSize; r++) {
          for (let c = 0; c < state.boardSize; c++) {
            if (state.board[r][c]?.dirgePitId === did) state.board[r][c] = null;
          }
        }
      } else {
        recordDiscard(state, tile);
        state.board[row][col] = null;
      }

      // If a prisoner was forced off their last tile, they are swallowed by darkness
      if (occupied) {
        state.phase = 'lost';
        state.subphase = 'ended';
        state.endReason = 'The final tile beneath your feet faded into Eternal Darkness.';
        addLog(state, 'defeat', state.endReason);
        return { ok: true };
      }

      addLog(state, 'warning', `Final Flickers consumes the ${formatTileName(tile.type)} at (${row + 1}, ${col + 1}).`);
      state.pending = null;
      advanceTurn(state);
      return { ok: true };
    }
  }

  return { ok: false, error: `Action '${action.type}' is not valid in subphase '${state.subphase}'.` };
}

function resolveStayCrumble(state, p, willCrumble) {
  if (willCrumble) {
    const oldR = p.row;
    const oldC = p.col;
    const oldTile = state.board[oldR][oldC];
    const monstersBefore = getMonstersSeeingCell(state, oldR, oldC);

    if (oldTile) recordDiscard(state, oldTile);
    state.board[oldR][oldC] = { id: `${oldTile?.id || 'stay'}_pit`, type: 'pit', rot: 0, crumbling: false, hasKey: false };
    p.falling = true;
    p.row = null;
    p.col = null;
    addLog(state, 'fall', `The crumbling stone collapses beneath ${p.name}!`);

    const { allHits } = resolveTriggeredMonsterChain(state, monstersBefore);
    const nextStep = { type: 'prompt_falls_internal', fallen: [{ prisonerId: p.id, pitRow: oldR, pitCol: oldC }], next: { type: 'end_turn' } };
    if (allHits.length > 0) {
      processHitQueue(state, allHits, nextStep);
    } else {
      promptFallEdgeQueue(state, [{ prisonerId: p.id, pitRow: oldR, pitCol: oldC }], { type: 'end_turn' });
    }
  } else {
    finishTurnOrFinalFlickers(state);
  }
}

function collectKeyIfPresent(state, p, r, c) {
  const tile = state.board[r][c];
  if (tile && tile.type === 'key' && tile.hasKey && !p.hasKey) {
    p.hasKey = true;
    tile.hasKey = false;
    state.stats.keysCollected++;
    addLog(state, 'key', `${p.name} claims a bone Key!`);
  }
}

function dedupeHitsForSameLand(hits, prisonerId, monsterType) {
  let seenDirect = false;
  return hits.filter((h) => {
    if (h.prisonerId === prisonerId && h.monsterType === monsterType) {
      if (seenDirect) return false;
      seenDirect = true;
    }
    return true;
  });
}

export function formatTileName(type) {
  const map = {
    start: 'Start Passage',
    straight: 'Straight Passage',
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
  return map[type] || type;
}

// Compute sanitized public state for clients (never leaks future Draw Stack order!)
export function serializePublicState(state) {
  const illuminated = Array.from(computeIlluminatedCells(state));

  // Compute active danger sightlines for visual telegraphing!
  const dangerCells = [];
  for (let r = 0; r < state.boardSize; r++) {
    for (let c = 0; c < state.boardSize; c++) {
      const tile = state.board[r][c];
      if (tile && MONSTER_TYPES.has(tile.type) && tile.type !== 'pit_fiend') {
        const sight = getMonsterLineCells(state, r, c, 'trigger');
        for (const s of sight) {
          dangerCells.push({ row: s.row, col: s.col, fromRow: r, fromCol: c, monsterType: tile.type });
        }
      }
    }
  }

  let actingPrisonerId = state.turnIndex;
  if (state.subphase === 'block_prompt' && state.pending?.currentHit) {
    actingPrisonerId = state.pending.currentHit.prisonerId;
  } else if (state.subphase === 'choose_fall_edge' && state.pending) {
    actingPrisonerId = state.pending.prisonerId;
  }

  return {
    config: state.config,
    boardSize: state.boardSize,
    phase: state.phase,
    subphase: state.subphase,
    turnIndex: state.turnIndex,
    actingPrisonerId,
    actingControllerPlayerId: getControllerPlayerId(state, actingPrisonerId),
    round: state.round,
    sharedFourthHolderId: state.activePlayerIds.length > 0
      ? state.activePlayerIds[state.sharedFourthHolderIdx % state.activePlayerIds.length]
      : null,
    board: state.board,
    prisoners: state.prisoners,
    drawStackRemaining: state.drawStack.length,
    initialStackSize: state.initialStackSize,
    discardCounts: state.discardCounts,
    totalKeysInGame: state.totalKeysInGame,
    totalGatesInGame: state.totalGatesInGame,
    finalFlickers: state.finalFlickers,
    omensRevealed: state.omensRevealed,
    dirgeSummoned: state.dirgeSummoned,
    pending: state.pending,
    legalActions: getLegalActions(state),
    illuminated,
    dangerCells,
    log: state.log.slice(-40),
    stats: state.stats,
    endReason: state.endReason
  };
}
