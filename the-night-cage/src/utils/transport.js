import Peer from 'peerjs';
import { DEFAULT_CONFIG } from '../../server/constants.js';
import {
  createInitialGameState,
  applyAction,
  serializePublicState
} from '../../server/engine.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'nightcage-room-';

const PEER_CONFIG = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

function randomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function randomId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// Detect whether an authoritative Node/WebSocket backend is running on this origin
export async function detectServerBackend() {
  if (typeof window === 'undefined') return false;
  if (window.__NC_FORCE_P2P__) return false;
  if (window.location.protocol === 'file:' || window.location.protocol === 'blob:') return false;
  if (window.location.hostname.endsWith('github.io')) return false;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 900);
  try {
    const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok);
  } catch {
    clearTimeout(timer);
    return false;
  }
}

// =========================================================================
// 1. WEBSOCKET TRANSPORT (Used on Node / Render / Docker / Local Server)
// =========================================================================
export function createWebSocketTransport(callbacks) {
  let ws = null;

  const connect = (initialMsg) => {
    close();
    callbacks.onStatus?.('ws-connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);

    ws.onopen = () => {
      callbacks.onStatus?.('ws-ready');
      ws.send(JSON.stringify(initialMsg));
    };

    ws.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.type === 'error') {
        callbacks.onError?.(msg.message);
      } else if (msg.type === 'cell_ping' && msg.ping) {
        callbacks.onCellPing?.(msg.ping);
      } else if (msg.type === 'room_state') {
        callbacks.onRoomState?.(msg.room, msg.youId, msg.event);
      }
    };

    ws.onerror = () => {
      callbacks.onError?.('WebSocket connection failed.');
    };

    ws.onclose = () => {
      callbacks.onStatus?.('disconnected');
    };
  };

  const send = (payload) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    } else {
      callbacks.onError?.('Disconnected from server.');
    }
  };

  const close = () => {
    if (ws) {
      ws.close();
      ws = null;
    }
  };

  return {
    mode: 'ws',
    createRoom: (name, clientId) => connect({ type: 'create_room', name, clientId }),
    joinRoom: (name, code, clientId) => connect({ type: 'join_room', name, code, clientId }),
    send,
    close
  };
}

// =========================================================================
// 2. WEBRTC P2P TRANSPORT (Used on GitHub Pages & Standalone Static Builds)
//    Host browser runs the exact same authoritative server/engine.js!
// =========================================================================
export function createP2PTransport(callbacks) {
  let peer = null;
  let role = null; // 'host' | 'guest'
  let room = null;
  let hostPlayerId = null;
  let guestConn = null;
  const guestConns = new Map(); // playerId -> DataConnection

  const serializeRoom = () => ({
    code: room.code,
    hostId: room.hostId,
    config: room.config,
    started: Boolean(room.gameState),
    canUndo: Boolean(room.gameState && room.history && room.history.length > 0),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      isSpectator: p.isSpectator
    })),
    chat: room.chat.slice(-50),
    gameState: room.gameState ? serializePublicState(room.gameState) : null
  });

  const broadcastHostState = (extraEvent = null) => {
    if (!room) return;
    const snapshot = serializeRoom();
    // Notify host UI immediately
    callbacks.onRoomState?.(snapshot, hostPlayerId, extraEvent);
    // Broadcast to all connected P2P guests
    for (const [pid, conn] of guestConns.entries()) {
      if (conn && conn.open) {
        try {
          conn.send({
            type: 'room_state',
            room: snapshot,
            youId: pid,
            event: extraEvent
          });
        } catch {
          // ignore broken channel
        }
      }
    }
  };

  const broadcastPing = (ping) => {
    callbacks.onCellPing?.(ping);
    for (const conn of guestConns.values()) {
      if (conn && conn.open) {
        try {
          conn.send({ type: 'cell_ping', ping });
        } catch {
          // ignore
        }
      }
    }
  };

  const handleHostMessage = (senderId, msg, replyError) => {
    if (!room) return;
    const sender = room.players.find((p) => p.id === senderId);
    if (!sender) return;

    if (msg.type === 'update_config') {
      if (room.hostId !== senderId) return replyError('Only the host can change settings.');
      if (room.gameState) return replyError('Cannot change settings after game start.');
      const activeCount = room.players.filter((p) => !p.isSpectator).length;
      const next = { ...room.config, ...(msg.config || {}) };
      next.prisonerCount = activeCount === 5 ? 5 : (next.prisonerCount === 5 ? 5 : 4);
      if (!['forgiving', 'standard', 'nightmare'].includes(next.difficulty)) next.difficulty = 'standard';
      next.advancedKeepers = Boolean(next.advancedKeepers);
      next.advancedPitFiends = Boolean(next.advancedPitFiends);
      next.bossPathless = Boolean(next.bossPathless);
      next.bossDirge = Boolean(next.bossDirge);
      room.config = next;
      broadcastHostState();
      return;
    }

    if (msg.type === 'start_game') {
      if (room.hostId !== senderId) return replyError('Only the host can start the game.');
      const activePlayers = room.players.filter((p) => !p.isSpectator);
      if (activePlayers.length === 0) return replyError('Need at least 1 player.');
      if (activePlayers.length === 5) room.config.prisonerCount = 5;
      room.gameState = createInitialGameState(room.config, activePlayers);
      room.history = [];
      broadcastHostState({ type: 'game_started' });
      return;
    }

    if (msg.type === 'return_to_lobby') {
      if (room.hostId !== senderId) return replyError('Only the host can return to lobby.');
      room.gameState = null;
      room.history = [];
      let activeCount = room.players.filter((p) => !p.isSpectator).length;
      for (const pl of room.players) {
        if (pl.isSpectator && pl.connected && activeCount < 5) {
          pl.isSpectator = false;
          activeCount++;
        }
      }
      broadcastHostState({ type: 'returned_lobby' });
      return;
    }

    if (msg.type === 'game_action') {
      if (!room.gameState) return replyError('No active game.');
      const snapshot = structuredClone(room.gameState);
      const res = applyAction(room.gameState, senderId, msg.action || {});
      if (!res.ok) return replyError(res.error);
      room.history.push(snapshot);
      if (room.history.length > 30) room.history.shift();
      broadcastHostState({ type: 'action_applied', actionType: msg.action?.type });
      return;
    }

    if (msg.type === 'undo_action') {
      if (sender.isSpectator) return replyError('Spectators cannot undo moves.');
      if (!room.gameState || !room.history || room.history.length === 0) {
        return replyError('Nothing to undo.');
      }
      room.gameState = room.history.pop();
      room.gameState.log.push({
        id: room.gameState.logSeq++,
        time: Date.now(),
        type: 'warning',
        text: `${sender.name} undid the last action.`
      });
      broadcastHostState({ type: 'action_undone' });
      return;
    }

    if (msg.type === 'ping_cell') {
      if (typeof msg.row !== 'number' || typeof msg.col !== 'number') return;
      broadcastPing({
        id: randomId(),
        row: msg.row,
        col: msg.col,
        playerId: sender.id,
        playerName: sender.name
      });
      return;
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 240);
      if (!text) return;
      room.chat.push({
        id: randomId(),
        time: Date.now(),
        system: false,
        playerId: sender.id,
        playerName: sender.name,
        text
      });
      if (room.chat.length > 80) room.chat.shift();
      broadcastHostState({ type: 'chat_message' });
    }
  };

  const openHostPeer = (code, retriesLeft = 2) => {
    callbacks.onStatus?.('p2p-connecting');
    try {
      peer = new Peer(`${PEER_PREFIX}${code}`, PEER_CONFIG);
    } catch {
      callbacks.onStatus?.('p2p-local-only');
      return;
    }

    peer.on('open', () => {
      callbacks.onStatus?.('p2p-ready');
    });

    peer.on('connection', (conn) => {
      let guestId = null;

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'join_room') {
          const cleanName = String(msg.name || 'Prisoner').trim().slice(0, 20) || 'Prisoner';
          const cid = msg.clientId ? String(msg.clientId).slice(0, 32) : randomId();
          let existing = room.players.find((p) => p.id === cid);

          if (existing) {
            existing.connected = true;
            existing.name = cleanName;
            guestId = existing.id;
            guestConns.set(guestId, conn);
            broadcastHostState({ type: 'reconnected', playerId: guestId });
            return;
          }

          const activeCount = room.players.filter((p) => !p.isSpectator).length;
          const isSpectator = Boolean(room.gameState) || activeCount >= 5;
          const player = { id: cid, name: cleanName, connected: true, isSpectator };
          room.players.push(player);
          guestId = cid;
          guestConns.set(guestId, conn);

          const newActive = room.players.filter((p) => !p.isSpectator).length;
          if (!room.gameState && newActive === 5) room.config.prisonerCount = 5;

          room.chat.push({
            id: randomId(),
            time: Date.now(),
            system: true,
            text: isSpectator ? `${cleanName} entered as a spectator.` : `${cleanName} joined the labyrinth.`
          });
          broadcastHostState({ type: 'joined', code: room.code });
          return;
        }

        if (!guestId) return;
        handleHostMessage(guestId, msg, (errText) => {
          try {
            conn.send({ type: 'error', message: errText });
          } catch {
            // ignore
          }
        });
      });

      conn.on('close', () => {
        if (!guestId || !room) return;
        const pl = room.players.find((p) => p.id === guestId);
        if (pl) pl.connected = false;
        guestConns.delete(guestId);
        broadcastHostState();
      });
    });

    peer.on('error', (err) => {
      if (err?.type === 'unavailable-id' && retriesLeft > 0 && room) {
        const freshCode = randomCode();
        room.code = freshCode;
        broadcastHostState();
        peer.destroy();
        openHostPeer(freshCode, retriesLeft - 1);
      } else {
        // Still allow host to play solo even if P2P signaling is blocked!
        callbacks.onStatus?.('p2p-local-only');
      }
    });
  };

  const createRoom = (name, clientId) => {
    close();
    role = 'host';
    const cleanName = String(name || 'Prisoner').trim().slice(0, 20) || 'Prisoner';
    hostPlayerId = clientId || randomId();
    const code = randomCode();

    room = {
      code,
      hostId: hostPlayerId,
      config: { ...DEFAULT_CONFIG },
      players: [{ id: hostPlayerId, name: cleanName, connected: true, isSpectator: false }],
      chat: [
        {
          id: randomId(),
          time: Date.now(),
          system: true,
          text: `${cleanName} lit a lantern and opened room ${code}.`
        }
      ],
      gameState: null,
      history: []
    };

    // Open room immediately for instant UI responsiveness, then register P2P ID
    broadcastHostState({ type: 'joined', code });
    openHostPeer(code);
  };

  const joinRoom = (name, rawCode, clientId) => {
    close();
    role = 'guest';
    const cleanName = String(name || 'Prisoner').trim().slice(0, 20) || 'Prisoner';
    const code = String(rawCode || '').trim().toUpperCase();
    const cid = clientId || randomId();

    callbacks.onStatus?.('p2p-connecting');
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        callbacks.onStatus?.('disconnected');
        callbacks.onError?.(`Could not reach room "${code}". Make sure the host's tab is open and the code is correct.`);
        close();
      }
    }, 10000);

    try {
      peer = new Peer(undefined, PEER_CONFIG);
    } catch {
      clearTimeout(timeout);
      callbacks.onError?.('WebRTC P2P is unavailable in this browser.');
      return;
    }

    peer.on('open', () => {
      guestConn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });

      guestConn.on('open', () => {
        settled = true;
        clearTimeout(timeout);
        callbacks.onStatus?.('p2p-ready');
        guestConn.send({ type: 'join_room', name: cleanName, code, clientId: cid });
      });

      guestConn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'error') {
          callbacks.onError?.(msg.message);
        } else if (msg.type === 'cell_ping' && msg.ping) {
          callbacks.onCellPing?.(msg.ping);
        } else if (msg.type === 'room_state') {
          callbacks.onRoomState?.(msg.room, msg.youId, msg.event);
        }
      });

      guestConn.on('close', () => {
        callbacks.onStatus?.('disconnected');
        callbacks.onError?.('Disconnected from the room host.');
      });

      guestConn.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          callbacks.onError?.(`Failed to connect to room "${code}".`);
        }
      });
    });

    peer.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        callbacks.onStatus?.('disconnected');
        if (err?.type === 'peer-unavailable') {
          callbacks.onError?.(`Room "${code}" was not found. Check the 4-letter code and ensure the host is online.`);
        } else {
          callbacks.onError?.('Could not reach the P2P signaling relay.');
        }
      }
    });
  };

  const send = (payload) => {
    if (role === 'host') {
      handleHostMessage(hostPlayerId, payload, (errText) => callbacks.onError?.(errText));
    } else if (role === 'guest') {
      if (guestConn && guestConn.open) {
        guestConn.send(payload);
      } else {
        callbacks.onError?.('Disconnected from host.');
      }
    }
  };

  const close = () => {
    for (const c of guestConns.values()) {
      try { c.close(); } catch {}
    }
    guestConns.clear();
    if (guestConn) {
      try { guestConn.close(); } catch {}
      guestConn = null;
    }
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    room = null;
    role = null;
  };

  return {
    mode: 'p2p',
    createRoom,
    joinRoom,
    send,
    close
  };
}
