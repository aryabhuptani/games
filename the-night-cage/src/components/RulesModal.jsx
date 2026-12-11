import React from 'react';

export function RulesModal({ onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="The Night Cage Rules">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
          <h2 className="modal-title" style={{ marginBottom: 0 }}>Field Guide — The Night Cage</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close Rules"
            style={{ fontSize: '1.1rem', lineHeight: 1, padding: '4px 8px' }}
          >
            &times;
          </button>
        </div>
        <div className="rules-list">
          <div>
            <h3>Objective</h3>
            <p>
              Every Prisoner must collect <strong>1 Key</strong> and gather together on the <strong>same Iron Gate</strong> before the darkness isolates you or all Gates/Keys are lost.
            </p>
          </div>

          <div>
            <h3>Candlelight &amp; Wrap-Around Labyrinth</h3>
            <p>
              Your candle illuminates only your current tile and the passages immediately adjacent to your open exits. Tiles that fall out of all candlelight vanish forever. All four edges of the board wrap around to the opposite side.
            </p>
          </div>

          <div>
            <h3>Your Turn: Move or Stay</h3>
            <p>
              <strong>Move</strong> 1 space along a connected passage (only Gates can hold multiple Prisoners), discard unlit tiles, then draw &amp; orient tiles for new open exits (press <code>R</code> to rotate).<br />
              <strong>Stay</strong> to gain +1 Nerve (max 2) and burn 1 tile from the stack — if it is a Monster, you must swap it onto a connected tile!
            </p>
          </div>

          <div>
            <h3>Crumbling Tiles &amp; Falling</h3>
            <p>
              Cracked tiles (Start, Straight, Keys, and 2 T-tiles) flip into <strong>Pits</strong> the turn after you step on them. Moving off leaves a Pit behind; Staying makes you <strong>Fall</strong>. Choose a Row or Column edge, and on your next turn land on an open space along that line before taking your normal turn.
            </p>
          </div>

          <div>
            <h3>Wax Eaters &amp; Lights Out</h3>
            <p>
              Wax Eaters attack down straight connected corridors (wrapping edges, blocked by walls/empty spaces/Pits) whenever a Prisoner moves in their sightline. Moving sideways out of sight triggers them while you evade. Being hit burns 3 tiles (2 if Blocked with Nerve) and flips you <strong>Lights Out</strong> — you cannot illuminate neighbors and must move blindly until standing adjacent &amp; connected to a Lit Prisoner to relight.
            </p>
          </div>

          <div>
            <h3>Nerve Tokens (Max 2)</h3>
            <p>
              Spend 1 Nerve to: <strong>Move Again</strong> after a move · <strong>Block</strong> (discard 2 instead of 3) · <strong>Charge</strong> onto a Monster · <strong>Stay</strong> while Lights Out · <strong>Sustain</strong> during Final Flickers to skip removing a tile.
            </p>
          </div>

          <div>
            <h3>Advanced &amp; Boss Monsters</h3>
            <p>
              <strong>Keepers:</strong> Persist in darkness and carry Keys; only strike Front/Left/Right (1 unblockable discard at range). Slip behind their green-marked rear to safely claim their Key!<br />
              <strong>Pit Fiends:</strong> Immediately turn every tile along all 4 non-wrapping diagonals into Pits.<br />
              <strong>The Pathless:</strong> Strikes its entire row and column through walls and Pits for 5 unblockable discards.<br />
              <strong>The Dirge:</strong> 1st Omen redraws; 2nd Omen summons a 9-space colossus that leaves a giant chasm pit.
            </p>
          </div>

          <div>
            <h3>Multiplayer Tip</h3>
            <p>
              Right-click any space on the board (or enable Ping Mode) to drop a glowing signal for your teammates while coordinating moves!
            </p>
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={onClose}>
            Return to the Dark
          </button>
        </div>
      </div>
    </div>
  );
}
