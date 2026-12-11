import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDrawStack,
  createInitialGameState,
  applyAction,
  getValidRotationsForConnection,
  getMonsterLineCells,
  discardUnlitTiles,
  checkRelighting,
  checkWinLoss
} from './engine.js';
import { getTileExits, oppositeDir } from './constants.js';

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('buildDrawStack produces exact official counts for 4p standard and advanced modes', () => {
  const std = buildDrawStack({ prisonerCount: 4, difficulty: 'standard' }, seededRng(1));
  const counts = {};
  for (const t of std.stack) counts[t.type] = (counts[t.type] || 0) + 1;

  assert.equal(counts.straight, 10);
  assert.equal(counts.t, 32);
  assert.equal(counts.fourway, 12);
  assert.equal(counts.gate, 4);
  assert.equal(counts.key, 6);
  assert.equal(counts.wax_eater, 12);
  // Top 8 opening tiles must be safe passages (no monsters, keys, gates)
  const top8 = std.stack.slice(-8);
  assert.ok(top8.every((t) => ['t', 'fourway', 'straight'].includes(t.type)));

  const adv = buildDrawStack({
    prisonerCount: 4,
    difficulty: 'standard',
    advancedKeepers: true,
    advancedPitFiends: true,
    bossPathless: true,
    bossDirge: true
  }, seededRng(2));
  const advCounts = {};
  for (const t of adv.stack) advCounts[t.type] = (advCounts[t.type] || 0) + 1;
  assert.equal(advCounts.key || 0, 0);
  assert.equal(advCounts.keeper, 6);
  assert.equal(advCounts.wax_eater, 4);
  assert.equal(advCounts.pit_fiend, 2);
  assert.equal(advCounts.pathless, 2);
  assert.equal(advCounts.omen, 2);
});

test('setup phase places 4 prisoners with illuminated openings and enters playing phase', () => {
  const players = [
    { id: 'p1', name: 'Alice', isSpectator: false },
    { id: 'p2', name: 'Bob', isSpectator: false }
  ];
  const state = createInitialGameState({ prisonerCount: 4 }, players, seededRng(7));
  assert.equal(state.phase, 'setup');
  assert.equal(state.boardSize, 6);

  const startPositions = [
    [1, 1],
    [1, 4],
    [4, 1],
    [4, 4]
  ];

  for (let i = 0; i < 4; i++) {
    const controller = i < 2 ? 'p1' : 'p2';
    const r1 = applyAction(state, controller, {
      type: 'place_start',
      row: startPositions[i][0],
      col: startPositions[i][1],
      rot: 0
    });
    assert.equal(r1.ok, true);

    while (state.subphase === 'place_drawn') {
      const target = state.pending.validTargets[0];
      const validRots = getValidRotationsForConnection(state.pending.tile.type, target.requiredExit);
      assert.ok(validRots.length > 0);
      const r2 = applyAction(state, controller, {
        type: 'place_drawn',
        row: target.row,
        col: target.col,
        rot: validRots[0]
      });
      assert.equal(r2.ok, true);
    }
  }

  assert.equal(state.phase, 'playing');
  assert.equal(state.subphase, 'choose_action');
  assert.equal(state.turnIndex, 0);
});

test('wrap-around movement, crumbling tile pit formation, and Wax Eater wrap-around LOS', () => {
  const players = [{ id: 'p1', name: 'Solo', isSpectator: false }];
  const state = createInitialGameState({ prisonerCount: 4 }, players, seededRng(9));
  state.phase = 'playing';
  state.subphase = 'choose_action';
  state.turnIndex = 0;

  // Put Prisoner 0 on (0, 0) on a crumbling straight N-S tile; place 4-way at (5, 0) (wraps North!)
  state.board[0][0] = { id: 'c1', type: 'straight', rot: 0, crumbling: true, hasKey: false };
  state.board[5][0] = { id: 'c2', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.board[4][0] = { id: 'm1', type: 'wax_eater', rot: 0, crumbling: false, hasKey: false };
  state.prisoners[0].row = 0;
  state.prisoners[0].col = 0;
  state.prisoners[0].nerve = 1;

  // Wax Eater at (4,0) sees (5,0) and wraps through to (0,0)!
  const sight = getMonsterLineCells(state, 4, 0, 'trigger');
  assert.ok(sight.some((c) => c.row === 5 && c.col === 0));
  assert.ok(sight.some((c) => c.row === 0 && c.col === 0));

  // Move Prisoner 0 North (wraps to 5,0 — STILL in Wax Eater LOS!)
  const res = applyAction(state, 'p1', { type: 'move', row: 5, col: 0 });
  assert.equal(res.ok, true);
  // Old tile (0,0) crumbled into a pit!
  assert.equal(state.board[0][0]?.type, 'pit');
  // Prisoner 0 has 1 nerve and was hit by Wax Eater -> paused at block_prompt!
  assert.equal(state.subphase, 'block_prompt');

  const stackBefore = state.drawStack.length;
  const blockRes = applyAction(state, 'p1', { type: 'resolve_block', block: true });
  assert.equal(blockRes.ok, true);
  assert.equal(state.prisoners[0].nerve, 0);
  assert.equal(state.prisoners[0].lightsOut, true);
  // Blocked -> discarded 2 tiles instead of 3!
  assert.equal(state.drawStack.length, stackBefore - 2);
});

test('Keeper persists in darkness and allows safe rear Key claim', () => {
  const players = [{ id: 'p1', name: 'Solo', isSpectator: false }];
  const state = createInitialGameState({ prisonerCount: 4, advancedKeepers: true }, players, seededRng(11));
  state.phase = 'playing';
  state.subphase = 'choose_action';
  state.turnIndex = 0;

  // Keeper at (2, 2) facing South (2) -> Rear is North (0)!
  state.board[2][2] = { id: 'k1', type: 'keeper', rot: 0, facing: 2, hasKey: true, crumbling: false };
  // Unlit Keeper must NOT be discarded!
  discardUnlitTiles(state);
  assert.equal(state.board[2][2]?.type, 'keeper');

  // Put Prisoner 0 North of Keeper at (1, 2)
  state.board[1][2] = { id: 'p_tile', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.board[1][3] = { id: 'safe_adj', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.prisoners[0].row = 1;
  state.prisoners[0].col = 2;

  // Keeper does NOT see North (1, 2)
  const sight = getMonsterLineCells(state, 2, 2, 'trigger');
  assert.equal(sight.some((c) => c.row === 1 && c.col === 2), false);

  // Move South onto Keeper from behind -> safe Key claim + scramble!
  const res = applyAction(state, 'p1', { type: 'move', row: 2, col: 2 });
  assert.equal(res.ok, true);
  assert.equal(state.prisoners[0].hasKey, true);
  assert.equal(state.prisoners[0].lightsOut, false);
  assert.equal(state.board[2][2].type, 'pit');
  assert.equal(state.subphase, 'scramble');
});

test('Pit Fiend turns non-wrapping diagonals into Pits and forces out-of-turn Fall', () => {
  const players = [{ id: 'p1', name: 'Solo', isSpectator: false }];
  const state = createInitialGameState({ prisonerCount: 4, advancedPitFiends: true }, players, seededRng(13));
  state.phase = 'playing';

  // Prisoner 0 at (2, 2), Prisoner 1 on diagonal (4, 5) relative to (2, 3)? Wait: (2,3) -> diagonal (3,4) and (4,5)!
  state.board[2][2] = { id: 'a', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.board[4][5] = { id: 'b', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.prisoners[0].row = 2;
  state.prisoners[0].col = 2;
  state.prisoners[1].row = 4;
  state.prisoners[1].col = 5;

  // Simulate drawing a Pit Fiend to place at (2, 3) (East of Prisoner 0)
  state.subphase = 'place_drawn';
  state.pending = {
    tile: { id: 'pf1', type: 'pit_fiend', rot: 0, crumbling: false, hasKey: false },
    validTargets: [{ row: 2, col: 3, sourceRow: 2, sourceCol: 2, dirFromSource: 1, requiredExit: 3, prisonerId: 0 }],
    prisonerIdsToIlluminate: [0],
    afterIllumination: { type: 'end_turn' }
  };

  const res = applyAction(state, 'p1', { type: 'place_drawn', row: 2, col: 3, rot: 0 });
  assert.equal(res.ok, true);
  // Pit Fiend itself became a Pit, and (4,5) on SE diagonal became a Pit!
  assert.equal(state.board[2][3]?.type, 'pit');
  assert.equal(state.prisoners[1].falling, true);
  assert.equal(state.subphase, 'choose_fall_edge');
  assert.equal(state.pending.prisonerId, 1);
});

test('The Pathless strikes entire row and column ignoring walls for 5 unblockable discards', () => {
  const players = [{ id: 'p1', name: 'Solo', isSpectator: false }];
  const state = createInitialGameState({ prisonerCount: 4, bossPathless: true }, players, seededRng(17));
  state.phase = 'playing';
  state.subphase = 'choose_action';
  state.turnIndex = 0;

  // Pathless at (2,2), Prisoner 0 at (2,3) moves East to (2,4) triggering it;
  // Prisoner 1 sits across empty gap at (5,2) -> STILL HIT by Pathless attack!
  state.board[2][2] = { id: 'pl1', type: 'pathless', rot: 0, crumbling: false, hasKey: false };
  state.board[2][3] = { id: 't1', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.board[2][4] = { id: 't2', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.board[5][2] = { id: 't3', type: 'fourway', rot: 0, crumbling: false, hasKey: false };
  state.prisoners[0].row = 2;
  state.prisoners[0].col = 3;
  state.prisoners[1].row = 5;
  state.prisoners[1].col = 2;

  const stackBefore = state.drawStack.length;
  const res = applyAction(state, 'p1', { type: 'move', row: 2, col: 4 });
  assert.equal(res.ok, true);
  // Both Prisoner 0 and Prisoner 1 hit for 5 unblockable discards each = 10 tiles, both Lights Out!
  assert.equal(state.prisoners[0].lightsOut, true);
  assert.equal(state.prisoners[1].lightsOut, true);
  assert.equal(state.drawStack.length, stackBefore - 10);
});

test('Relighting restores candle and Win triggers when all Prisoners with Keys reach same Gate', () => {
  const players = [{ id: 'p1', name: 'Solo', isSpectator: false }];
  const state = createInitialGameState({ prisonerCount: 4 }, players, seededRng(21));
  state.phase = 'playing';
  state.subphase = 'choose_action';

  state.board[2][2] = { id: 'g1', type: 'gate', rot: 0, crumbling: false, hasKey: false };
  state.board[2][3] = { id: 'f1', type: 'fourway', rot: 0, crumbling: false, hasKey: false };

  // Prisoners 0, 1, 2 on Gate with Keys; Prisoner 3 Lights Out on (2,3) with Key
  for (let i = 0; i < 3; i++) {
    state.prisoners[i].row = 2;
    state.prisoners[i].col = 2;
    state.prisoners[i].hasKey = true;
  }
  state.prisoners[3].row = 2;
  state.prisoners[3].col = 3;
  state.prisoners[3].hasKey = true;
  state.prisoners[3].lightsOut = true;

  // Relighting check works
  const relit = checkRelighting(state);
  assert.deepEqual(relit, [3]);
  assert.equal(state.prisoners[3].lightsOut, false);

  // Move Prisoner 3 onto Gate -> WIN!
  state.turnIndex = 3;
  const res = applyAction(state, 'p1', { type: 'move', row: 2, col: 2 });
  assert.equal(res.ok, true);
  assert.equal(state.phase, 'won');
});
