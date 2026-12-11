import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import crypto from 'crypto';
import { DEFAULT_CONFIG } from './constants.js';
import {
  createInitialGameState,
  applyAction,
  serializePublicState
} from './engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json());

// Health endpoint for hosting providers (Render, Railway, Fly, Docker, etc.)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: rooms.size,
    uptime: Math.floor(process.uptime())
  });
});

app.get('/favicon.ico', (_req, res) => res.status(204).end());

// Serve production Vite build when present
app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
  res.sendFile(path.join(DIST_DIR, 'index.html'), (err) => {
    if (err) {
      res.status(200).send('The Night Cage server is running. Run `npm run build` or connect via Vite dev server.');
    }
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// In-memory multiplayer room store
const rooms = new Map();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateId() {
  return crypto.randomBytes(6).toString('hex');
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room) {
  return {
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
  };
}

function broadcastRoom(room, extraEvent = null) {
  const snapshot = serializeRoom(room);
  for (const player of room.players) {
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      sendJson(player.ws, {
        type: 'room_state',
        room: snapshot,
        youId: player.id,
        event: extraEvent
      });
    }
  }
}

function cleanupEmptyRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const anyConnected = room.players.some((p) => p.connected);
    if (!anyConnected && now - room.lastActivity > 1000 * 60 * 30) {
      rooms.delete(code);
    }
  }
}

setInterval(cleanupEmptyRooms, 1000 * 60 * 5).unref();

wss.on('connection', (ws) => {
  let currentRoom = null;
  let currentPlayer = null;

  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON payload.' });
      return;
    }

    // CREATE ROOM
    if (msg.type === 'create_room') {
      const name = String(msg.name || 'Prisoner').trim().slice(0, 20) || 'Prisoner';
      const code = generateRoomCode();
      const playerId = msg.clientId ? String(msg.clientId).slice(0, 32) : generateId();
      const player = { id: playerId, name, connected: true, isSpectator: false, ws };

      const room = {
        code,
        hostId: playerId,
        config: { ...DEFAULT_CONFIG },
        players: [player],
        chat: [
          {
            id: generateId(),
            time: Date.now(),
            system: true,
            text: `${name} lit a lantern and opened room ${code}.`
          }
        ],
        gameState: null,
        history: [],
        lastActivity: Date.now()
      };

      rooms.set(code, room);
      currentRoom = room;
      currentPlayer = player;
      broadcastRoom(room, { type: 'joined', code });
      return;
    }

    // JOIN ROOM
    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const name = String(msg.name || 'Prisoner').trim().slice(0, 20) || 'Prisoner';
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'error', message: `Room "${code}" was not found.` });
        return;
      }

      const clientId = msg.clientId ? String(msg.clientId).slice(0, 32) : null;
      let existing = clientId ? room.players.find((p) => p.id === clientId) : null;

      if (existing) {
        existing.ws = ws;
        existing.connected = true;
        if (name) existing.name = name;
        currentRoom = room;
        currentPlayer = existing;
        room.lastActivity = Date.now();
        broadcastRoom(room, { type: 'reconnected', playerId: existing.id });
        return;
      }

      const activeCount = room.players.filter((p) => !p.isSpectator).length;
      const isSpectator = Boolean(room.gameState) || activeCount >= 5;
      const playerId = clientId || generateId();
      const player = { id: playerId, name, connected: true, isSpectator, ws };
      room.players.push(player);
      room.lastActivity = Date.now();

      // Auto-switch to 5-prisoner 7x7 board when 5th player joins in lobby
      const newActiveCount = room.players.filter((p) => !p.isSpectator).length;
      if (!room.gameState && newActiveCount === 5) {
        room.config.prisonerCount = 5;
      }

      room.chat.push({
        id: generateId(),
        time: Date.now(),
        system: true,
        text: isSpectator
          ? `${name} entered as a spectator.`
          : `${name} joined the labyrinth.`
      });

      currentRoom = room;
      currentPlayer = player;
      broadcastRoom(room, { type: 'joined', code });
      return;
    }

    if (!currentRoom || !currentPlayer) {
      sendJson(ws, { type: 'error', message: 'You must join or create a room first.' });
      return;
    }

    currentRoom.lastActivity = Date.now();

    // UPDATE CONFIG (Host only, in lobby)
    if (msg.type === 'update_config') {
      if (currentRoom.hostId !== currentPlayer.id) {
        sendJson(ws, { type: 'error', message: 'Only the room host can change settings.' });
        return;
      }
      if (currentRoom.gameState) {
        sendJson(ws, { type: 'error', message: 'Cannot change settings after the game has started.' });
        return;
      }
      const activeCount = currentRoom.players.filter((p) => !p.isSpectator).length;
      const next = { ...currentRoom.config, ...(msg.config || {}) };
      next.prisonerCount = activeCount === 5 ? 5 : (next.prisonerCount === 5 ? 5 : 4);
      if (!['forgiving', 'standard', 'nightmare'].includes(next.difficulty)) {
        next.difficulty = 'standard';
      }
      next.advancedKeepers = Boolean(next.advancedKeepers);
      next.advancedPitFiends = Boolean(next.advancedPitFiends);
      next.bossPathless = Boolean(next.bossPathless);
      next.bossDirge = Boolean(next.bossDirge);
      currentRoom.config = next;
      broadcastRoom(currentRoom);
      return;
    }

    // START GAME (Host only)
    if (msg.type === 'start_game') {
      if (currentRoom.hostId !== currentPlayer.id) {
        sendJson(ws, { type: 'error', message: 'Only the room host can start the game.' });
        return;
      }
      const activePlayers = currentRoom.players.filter((p) => !p.isSpectator);
      if (activePlayers.length === 0) {
        sendJson(ws, { type: 'error', message: 'Need at least 1 player to start.' });
        return;
      }
      if (activePlayers.length === 5) {
        currentRoom.config.prisonerCount = 5;
      }
      currentRoom.gameState = createInitialGameState(currentRoom.config, activePlayers);
      currentRoom.history = [];
      broadcastRoom(currentRoom, { type: 'game_started' });
      return;
    }

    // RETURN TO LOBBY / PLAY AGAIN (Host only)
    if (msg.type === 'return_to_lobby') {
      if (currentRoom.hostId !== currentPlayer.id) {
        sendJson(ws, { type: 'error', message: 'Only the host can reset to the lobby.' });
        return;
      }
      currentRoom.gameState = null;
      currentRoom.history = [];
      // Promote waiting spectators up to 5 players
      let activeCount = currentRoom.players.filter((p) => !p.isSpectator).length;
      for (const pl of currentRoom.players) {
        if (pl.isSpectator && pl.connected && activeCount < 5) {
          pl.isSpectator = false;
          activeCount++;
        }
      }
      broadcastRoom(currentRoom, { type: 'returned_lobby' });
      return;
    }

    // GAME ACTION
    if (msg.type === 'game_action') {
      if (!currentRoom.gameState) {
        sendJson(ws, { type: 'error', message: 'No active game.' });
        return;
      }
      const snapshot = structuredClone(currentRoom.gameState);
      const res = applyAction(currentRoom.gameState, currentPlayer.id, msg.action || {});
      if (!res.ok) {
        sendJson(ws, { type: 'error', message: res.error });
        return;
      }
      currentRoom.history.push(snapshot);
      if (currentRoom.history.length > 30) currentRoom.history.shift();
      broadcastRoom(currentRoom, { type: 'action_applied', actionType: msg.action?.type });
      return;
    }

    // UNDO LAST ACTION (Any active player in cooperative play)
    if (msg.type === 'undo_action') {
      if (currentPlayer.isSpectator) {
        sendJson(ws, { type: 'error', message: 'Spectators cannot undo moves.' });
        return;
      }
      if (!currentRoom.gameState || !currentRoom.history || currentRoom.history.length === 0) {
        sendJson(ws, { type: 'error', message: 'Nothing to undo.' });
        return;
      }
      currentRoom.gameState = currentRoom.history.pop();
      currentRoom.gameState.log.push({
        id: currentRoom.gameState.logSeq++,
        time: Date.now(),
        type: 'warning',
        text: `${currentPlayer.name} undid the last action.`
      });
      broadcastRoom(currentRoom, { type: 'action_undone' });
      return;
    }

    // BOARD PING (Collaborative strategy marker!)
    if (msg.type === 'ping_cell') {
      const { row, col } = msg;
      if (typeof row !== 'number' || typeof col !== 'number') return;
      for (const pl of currentRoom.players) {
        sendJson(pl.ws, {
          type: 'cell_ping',
          ping: {
            id: generateId(),
            row,
            col,
            playerId: currentPlayer.id,
            playerName: currentPlayer.name
          }
        });
      }
      return;
    }

    // CHAT MESSAGE
    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 240);
      if (!text) return;
      currentRoom.chat.push({
        id: generateId(),
        time: Date.now(),
        system: false,
        playerId: currentPlayer.id,
        playerName: currentPlayer.name,
        text
      });
      if (currentRoom.chat.length > 80) currentRoom.chat.shift();
      broadcastRoom(currentRoom, { type: 'chat_message' });
      return;
    }
  });

  ws.on('close', () => {
    if (!currentRoom || !currentPlayer) return;
    currentPlayer.connected = false;
    currentPlayer.ws = null;
    currentRoom.lastActivity = Date.now();

    // Transfer host if host disconnected while in lobby
    if (!currentRoom.gameState && currentRoom.hostId === currentPlayer.id) {
      const nextHost = currentRoom.players.find((p) => p.connected && !p.isSpectator);
      if (nextHost) currentRoom.hostId = nextHost.id;
    }
    broadcastRoom(currentRoom);
  });
});

// Keep-alive heartbeat to drop dead sockets cleanly
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`The Night Cage server listening on http://localhost:${PORT}`);
});
