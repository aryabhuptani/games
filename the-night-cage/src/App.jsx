import React, { useState, useEffect, useRef, useCallback } from 'react';
import { HomeScreen, LobbyScreen } from './components/Lobby.jsx';
import { GameTable } from './components/GameTable.jsx';
import { RulesModal } from './components/RulesModal.jsx';
import { soundEngine } from './utils/sound.js';
import {
  detectServerBackend,
  createWebSocketTransport,
  createP2PTransport
} from './utils/transport.js';

function getOrCreateClientId() {
  try {
    let id = sessionStorage.getItem('nc_client_id');
    if (!id) {
      id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      sessionStorage.setItem('nc_client_id', id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

export default function App() {
  const [room, setRoom] = useState(null);
  const [youId, setYouId] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [transportStatus, setTransportStatus] = useState('idle');
  const [toast, setToast] = useState(null);
  const [showRules, setShowRules] = useState(false);
  const [pings, setPings] = useState([]);

  const transportRef = useRef(null);
  const toastTimerRef = useRef(null);
  const lastLogIdRef = useRef(0);
  const hasServerRef = useRef(null);

  const initialRoomCode = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('room') || '').toUpperCase().slice(0, 6);
    } catch {
      return '';
    }
  })();

  // Pre-detect backend mode cleanly on mount
  useEffect(() => {
    detectServerBackend().then((hasBackend) => {
      hasServerRef.current = hasBackend;
    });
  }, []);

  const showToast = useCallback((text, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const createTransportInstance = useCallback(async () => {
    if (transportRef.current) {
      transportRef.current.close();
      transportRef.current = null;
    }

    const useServer = hasServerRef.current !== null
      ? hasServerRef.current
      : await detectServerBackend();
    hasServerRef.current = useServer;

    const callbacks = {
      onStatus: (status) => {
        setTransportStatus(status);
        if (status === 'ws-ready' || status === 'p2p-ready' || status === 'p2p-local-only' || status === 'disconnected') {
          setConnecting(false);
        }
      },
      onError: (message) => {
        setConnecting(false);
        showToast(message, true);
      },
      onCellPing: (ping) => {
        setPings((prev) => [...prev, ping]);
        setTimeout(() => {
          setPings((prev) => prev.filter((p) => p.id !== ping.id));
        }, 1400);
      },
      onRoomState: (nextRoom, nextYouId) => {
        setConnecting(false);
        setRoom(nextRoom);
        setYouId(nextYouId);

        // Update shareable ?room= URL when on http(s)
        if (nextRoom?.code && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
          try {
            const url = new URL(window.location.href);
            if (url.searchParams.get('room') !== nextRoom.code) {
              url.searchParams.set('room', nextRoom.code);
              window.history.replaceState({}, '', url.toString());
            }
          } catch {
            // ignore in sandboxed iframes
          }
        }

        const logs = nextRoom?.gameState?.log || [];
        const newest = logs[logs.length - 1];
        if (newest && newest.id > lastLogIdRef.current) {
          lastLogIdRef.current = newest.id;
          if (newest.type === 'key' || newest.type === 'victory') soundEngine.playKeyChime();
          else if (newest.type === 'monster' || newest.type === 'lights_out') soundEngine.playMonsterScreech();
        }
      }
    };

    const transport = useServer
      ? createWebSocketTransport(callbacks)
      : createP2PTransport(callbacks);
    transportRef.current = transport;
    return transport;
  }, [showToast]);

  const handleCreateRoom = useCallback(async (name) => {
    setConnecting(true);
    const transport = await createTransportInstance();
    transport.createRoom(name, getOrCreateClientId());
  }, [createTransportInstance]);

  const handleJoinRoom = useCallback(async (name, code) => {
    setConnecting(true);
    const transport = await createTransportInstance();
    transport.joinRoom(name, code, getOrCreateClientId());
  }, [createTransportInstance]);

  const sendMsg = useCallback((payload) => {
    if (transportRef.current) {
      transportRef.current.send(payload);
    } else {
      showToast('Not connected to a room.', true);
    }
  }, [showToast]);

  const handleLeaveRoom = () => {
    if (transportRef.current) {
      transportRef.current.close();
      transportRef.current = null;
    }
    setRoom(null);
    setYouId(null);
    setTransportStatus('idle');
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      } catch {}
    }
  };

  const handleCopyInvite = () => {
    if (!room?.code) return;
    const isWeb = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const text = isWeb
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : room.code;
    navigator.clipboard?.writeText(text).then(
      () => showToast(isWeb ? `Invite link copied for room ${room.code}` : `Room code ${room.code} copied`),
      () => showToast(`Share room code: ${room.code}`)
    );
  };

  useEffect(() => {
    return () => {
      if (transportRef.current) transportRef.current.close();
    };
  }, []);

  const inGame = Boolean(room && room.started && room.gameState);

  return (
    <div className={`app-shell ${inGame ? 'in-game' : ''}`}>
      {!room ? (
        <HomeScreen
          initialRoomCode={initialRoomCode}
          connecting={connecting}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      ) : !room.started || !room.gameState ? (
        <LobbyScreen
          room={room}
          youId={youId}
          transportStatus={transportStatus}
          onUpdateConfig={(config) => sendMsg({ type: 'update_config', config })}
          onStartGame={() => sendMsg({ type: 'start_game' })}
          onLeaveRoom={handleLeaveRoom}
          onCopyInvite={handleCopyInvite}
          onOpenRules={() => setShowRules(true)}
        />
      ) : (
        <GameTable
          room={room}
          youId={youId}
          pings={pings}
          onAction={(action) => sendMsg({ type: 'game_action', action })}
          onUndo={() => sendMsg({ type: 'undo_action' })}
          onPingCell={(row, col) => sendMsg({ type: 'ping_cell', row, col })}
          onSendChat={(text) => sendMsg({ type: 'chat', text })}
          onReturnLobby={() => sendMsg({ type: 'return_to_lobby' })}
          onLeaveRoom={handleLeaveRoom}
          onCopyInvite={handleCopyInvite}
          onOpenRules={() => setShowRules(true)}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {toast && (
        <div className={`toast-banner ${toast.isError ? 'error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
