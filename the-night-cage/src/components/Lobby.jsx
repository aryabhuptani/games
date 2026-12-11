import React, { useState } from 'react';
import { TileSVG } from './TileArt.jsx';

export function HomeScreen({ initialRoomCode = '', onCreateRoom, onJoinRoom, connecting }) {
  const [name, setName] = useState(() => localStorage.getItem('nc_name') || '');
  const [code, setCode] = useState(initialRoomCode);

  const saveAndCreate = (e) => {
    e.preventDefault();
    const clean = name.trim() || 'Wanderer';
    localStorage.setItem('nc_name', clean);
    onCreateRoom(clean);
  };

  const saveAndJoin = (e) => {
    e.preventDefault();
    const clean = name.trim() || 'Wanderer';
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return;
    localStorage.setItem('nc_name', clean);
    onJoinRoom(clean, cleanCode);
  };

  return (
    <main className="home-screen">
      <div className="home-candle-aura" aria-hidden="true" />
      <header className="home-header">
        <svg viewBox="0 0 64 88" className="home-flame-emblem" aria-hidden="true">
          <ellipse cx="32" cy="24" rx="18" ry="22" fill="rgba(242, 184, 84, 0.2)" />
          <path
            d="M32,6 C41,19 42,30 32,37 C22,30 23,19 32,6 Z"
            fill="#e8a848"
            style={{ transformOrigin: '32px 36px', animation: 'flameDance 2.6s ease-in-out infinite' }}
          />
          <path
            d="M32,16 C36,23 36,30 32,34 C28,30 28,23 32,16 Z"
            fill="#fff5da"
            style={{ transformOrigin: '32px 34px', animation: 'flameDance 2.1s ease-in-out infinite' }}
          />
          <line x1="32" y1="35" x2="32" y2="43" stroke="#1c1815" strokeWidth="2.2" />
          <path d="M22,43 L42,43 L44,82 L20,82 Z" fill="#d9cebc" stroke="#2c2621" strokeWidth="2" />
          <path d="M26,43 V58 Q26,62 29,58 V43" fill="#f3ebd8" opacity="0.65" />
          <line x1="12" y1="83" x2="52" y2="83" stroke="#7d6e5c" strokeWidth="2" strokeLinecap="round" />
        </svg>

        <h1 className="home-title">The Night Cage</h1>
        <p className="home-epigraph">&ldquo;You have nothing but your fear, your candle, and a question… How long will your light last?&rdquo;</p>
      </header>

      <section className="home-panel" aria-label="Enter the Labyrinth">
        <form onSubmit={saveAndCreate}>
          <label htmlFor="player-name-input" className="field-label">
            Your Name in the Dark
          </label>
          <input
            id="player-name-input"
            className="input-field"
            type="text"
            maxLength={20}
            placeholder="e.g. Clara, Vance, Sol..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />

          <button
            id="create-room-btn"
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 14, padding: '12px 18px' }}
            disabled={connecting}
          >
            {connecting ? 'Kindling Room…' : 'Light a New Room'}
          </button>
        </form>

        <div className="home-divider">or join companions</div>

        <form onSubmit={saveAndJoin} className="join-row">
          <input
            id="room-code-input"
            className="input-field input-code"
            type="text"
            maxLength={6}
            placeholder="CODE"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            aria-label="Room Code"
          />
          <button
            id="join-room-btn"
            type="submit"
            className="btn"
            disabled={connecting || code.trim().length < 4}
          >
            Join Room
          </button>
        </form>
      </section>

      <p className="home-footer-note">
        1–5 players cooperative tabletop labyrinth · Share your 4-letter room code to play online together, or descend solo controlling all four candles.
      </p>
    </main>
  );
}

export function LobbyScreen({
  room,
  youId,
  transportStatus = 'idle',
  onUpdateConfig,
  onStartGame,
  onLeaveRoom,
  onCopyInvite,
  onOpenRules
}) {
  const isHost = room.hostId === youId;
  const activePlayers = room.players.filter((p) => !p.isSpectator);
  const cfg = room.config;

  const statusLabel =
    transportStatus === 'ws-ready' ? 'Server Live' :
    transportStatus === 'p2p-ready' ? 'P2P Online · Share Code' :
    transportStatus === 'p2p-connecting' ? 'Connecting P2P…' :
    transportStatus === 'p2p-local-only' ? 'Local Solo Mode' :
    '';

  const toggleCfg = (key) => {
    if (!isHost) return;
    onUpdateConfig({ [key]: !cfg[key] });
  };

  const setField = (key, val) => {
    if (!isHost) return;
    onUpdateConfig({ [key]: val });
  };

  const prisonerAssignmentHint = () => {
    const n = activePlayers.length;
    if (n === 1) return 'Solo Descent: You control all 4 Prisoners (or 5 on 7×7).';
    if (n === 2) return '2 Players: Each player guides 2 Prisoners consecutively.';
    if (n === 3 && cfg.prisonerCount === 4) return '3 Players: Each guides 1 Prisoner, and the 4th Prisoner rotates clockwise.';
    if (n === 4 && cfg.prisonerCount === 4) return '4 Players: Classic 6×6 labyrinth — one candle per soul.';
    return `${n} Players on a ${cfg.prisonerCount === 5 ? '7×7' : '6×6'} board with ${cfg.prisonerCount} Prisoners.`;
  };

  return (
    <main className="lobby-screen">
      <div className="lobby-top">
        <div className="lobby-room-badge">
          <div>
            <div className="field-label" style={{ marginBottom: 4 }}>Room Code</div>
            <div id="lobby-room-code" className="room-code-box">{room.code}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            <button id="copy-invite-btn" className="btn btn-sm" onClick={onCopyInvite}>
              Copy Invite Link
            </button>
            {statusLabel && (
              <span style={{ fontSize: '0.72rem', color: transportStatus === 'p2p-local-only' ? 'var(--ink-ash)' : 'var(--safe-sage)', letterSpacing: '0.06em' }}>
                ● {statusLabel}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-ghost btn-sm" onClick={onOpenRules}>
            Field Guide
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onLeaveRoom}>
            Leave Room
          </button>
        </div>
      </div>

      <div className="lobby-grid">
        {/* Left: Players Roster */}
        <section className="stone-section">
          <div className="section-heading">
            <span>Gathered Souls</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--ink-parchment)' }}>
              {activePlayers.length} / 5
            </span>
          </div>

          <div className="player-roster">
            {room.players.map((pl) => (
              <div key={pl.id} className="player-row">
                <div className="player-row-left">
                  <span className={`status-dot ${pl.connected ? '' : 'offline'}`} />
                  <span style={{ fontWeight: 500 }}>
                    {pl.name} {pl.id === youId ? '(You)' : ''}
                  </span>
                </div>
                <span className={`role-tag ${pl.id === room.hostId ? 'host' : ''}`}>
                  {pl.id === room.hostId ? 'Host' : pl.isSpectator ? 'Spectator' : 'Prisoner'}
                </span>
              </div>
            ))}
          </div>

          <p style={{ marginTop: 14, fontSize: '0.8rem', color: 'var(--ink-ash)', lineHeight: 1.55 }}>
            {prisonerAssignmentHint()}
          </p>

          <div style={{ marginTop: 22 }}>
            {isHost ? (
              <button
                id="start-game-btn"
                className="btn btn-primary"
                style={{ width: '100%', padding: '12px 18px' }}
                onClick={onStartGame}
              >
                Enter The Night Cage
              </button>
            ) : (
              <div
                style={{
                  textAlign: 'center',
                  padding: '11px 14px',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: '4px',
                  fontSize: '0.84rem',
                  color: 'var(--ink-ash)'
                }}
              >
                Waiting for the host to light the candles…
              </div>
            )}
          </div>
        </section>

        {/* Right: Labyrinth Configuration & Advanced Monsters */}
        <section className="stone-section">
          <div className="section-heading">
            <span>Labyrinth Conditions</span>
            {!isHost && (
              <span style={{ fontSize: '0.7rem', color: 'var(--ink-ash)', letterSpacing: '0.06em' }}>
                Host Configured
              </span>
            )}
          </div>

          <div className="config-group">
            <div className="field-label">Board &amp; Prisoner Count</div>
            <div className="segmented-row two-col">
              <button
                type="button"
                className={`seg-btn ${cfg.prisonerCount === 4 ? 'active' : ''}`}
                disabled={!isHost || activePlayers.length === 5}
                onClick={() => setField('prisonerCount', 4)}
              >
                4 Prisoners · 6×6
              </button>
              <button
                type="button"
                className={`seg-btn ${cfg.prisonerCount === 5 ? 'active' : ''}`}
                disabled={!isHost}
                onClick={() => setField('prisonerCount', 5)}
              >
                5 Prisoners · 7×7
              </button>
            </div>
          </div>

          <div className="config-group">
            <div className="field-label">Difficulty (Key &amp; Threat Balance)</div>
            <div className="segmented-row">
              {['forgiving', 'standard', 'nightmare'].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`seg-btn ${cfg.difficulty === lvl ? 'active' : ''}`}
                  disabled={!isHost}
                  onClick={() => setField('difficulty', lvl)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="config-group" style={{ marginBottom: 0 }}>
            <div className="field-label">Advanced &amp; Boss Monsters</div>
            <div className="monster-toggle-list">
              <button
                id="toggle-keepers"
                type="button"
                className={`monster-toggle ${cfg.advancedKeepers ? 'enabled' : ''} ${!isHost ? 'disabled' : ''}`}
                onClick={() => toggleCfg('advancedKeepers')}
              >
                <div className="monster-toggle-icon">
                  <TileSVG tile={{ id: 'ico_k', type: 'keeper', facing: 0, hasKey: true }} />
                </div>
                <div>
                  <div className="monster-toggle-title">
                    Keepers <span className="monster-tier">Advanced</span>
                  </div>
                  <div className="monster-toggle-desc">
                    Replaces Key tiles. Keepers persist in darkness and hold Keys inside their bodies — approach safely from behind, or Charge at great cost.
                  </div>
                </div>
              </button>

              <button
                id="toggle-pit-fiends"
                type="button"
                className={`monster-toggle ${cfg.advancedPitFiends ? 'enabled' : ''} ${!isHost ? 'disabled' : ''}`}
                onClick={() => toggleCfg('advancedPitFiends')}
              >
                <div className="monster-toggle-icon">
                  <TileSVG tile={{ id: 'ico_pf', type: 'pit_fiend' }} />
                </div>
                <div>
                  <div className="monster-toggle-title">
                    Pit Fiends <span className="monster-tier">Advanced</span>
                  </div>
                  <div className="monster-toggle-desc">
                    When illuminated, immediately shatters every tile in all four diagonal lines into bottomless Pits (stopping at board edges).
                  </div>
                </div>
              </button>

              <button
                id="toggle-pathless"
                type="button"
                className={`monster-toggle ${cfg.bossPathless ? 'enabled' : ''} ${!isHost ? 'disabled' : ''}`}
                onClick={() => toggleCfg('bossPathless')}
              >
                <div className="monster-toggle-icon">
                  <TileSVG tile={{ id: 'ico_pl', type: 'pathless' }} />
                </div>
                <div>
                  <div className="monster-toggle-title">
                    The Pathless <span className="monster-tier">Boss</span>
                  </div>
                  <div className="monster-toggle-desc">
                    When triggered, strikes every space along its entire row and column through walls, gaps, and Pits for 5 unblockable discards.
                  </div>
                </div>
              </button>

              <button
                id="toggle-dirge"
                type="button"
                className={`monster-toggle ${cfg.bossDirge ? 'enabled' : ''} ${!isHost ? 'disabled' : ''}`}
                onClick={() => toggleCfg('bossDirge')}
              >
                <div className="monster-toggle-icon">
                  <TileSVG tile={{ id: 'ico_om', type: 'omen' }} />
                </div>
                <div>
                  <div className="monster-toggle-title">
                    The Dirge &amp; Omens <span className="monster-tier">Boss</span>
                  </div>
                  <div className="monster-toggle-desc">
                    Shuffles 2 Omens into the stack. The second Omen summons a colossal 9-space monolith that crushes everything beneath into a massive abyss.
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
