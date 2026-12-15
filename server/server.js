const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 8080);
const MAX_HUMANS_PER_ROOM = Number(process.env.MAX_PLAYERS || 16);
const MAX_PLACED_BLOCKS = 80;

const rooms = new Map(); // roomId -> { clients: Map<peerId, clientInfo>, sharedVars: Map, placedBlocks: Array }

function sanitizeRoom(room) {
  return (
    String(room || 'arena_1')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .slice(0, 32) || 'arena-1'
  );
}

function getOrCreateRoom(roomId) {
  const clean = sanitizeRoom(roomId);
  if (!rooms.has(clean)) {
    rooms.set(clean, {
      id: clean,
      clients: new Map(),
      sharedVars: new Map(),
      placedBlocks: []
    });
  }
  return rooms.get(clean);
}

function broadcast(room, dataObj, exceptWs = null) {
  const payload = JSON.stringify(dataObj);
  for (const client of room.clients.values()) {
    if (client.ws !== exceptWs && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(payload);
      } catch (_) {}
    }
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let totalPlayers = 0;
  for (const r of rooms.values()) {
    totalPlayers += r.clients.size;
  }

  res.writeHead(200);
  res.end(
    JSON.stringify({
      ok: true,
      game: 'T-GUNS Online',
      rooms: rooms.size,
      players: totalPlayers,
      maxPlayersPerRoom: MAX_HUMANS_PER_ROOM,
      uptimeSec: Math.round(process.uptime())
    })
  );
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let currentRoom = null;
  let currentPeerId = null;
  let currentName = 'Oyuncu';

  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  const initRoomParam = url.searchParams.get('room');
  const initPeerParam = url.searchParams.get('peerId');
  if (initRoomParam && initPeerParam) {
    attachToRoom(initRoomParam, { peerId: initPeerParam, name: url.searchParams.get('name') || 'Oyuncu' });
  }

  function attachToRoom(roomId, meta = {}) {
    const room = getOrCreateRoom(roomId);
    const peerId = String(meta.peerId || `p_${Math.random().toString(36).slice(2, 8)}`);

    if (!room.clients.has(peerId) && room.clients.size >= MAX_HUMANS_PER_ROOM) {
      try {
        ws.send(
          JSON.stringify({
            type: 'room_full',
            targetId: peerId,
            maxPlayers: MAX_HUMANS_PER_ROOM,
            roomId: room.id
          })
        );
      } catch (_) {}
      setTimeout(() => {
        try {
          ws.close(1008, 'Room full');
        } catch (_) {}
      }, 100);
      return null;
    }

    currentRoom = room;
    currentPeerId = peerId;
    currentName = String(meta.name || currentName).slice(0, 32);

    room.clients.set(peerId, {
      ws,
      peerId,
      name: currentName,
      team: meta.team || 'ffa',
      color: meta.color || '#38bdf8'
    });

    // Sync room config, shared vars & placed blocks to late joiner
    try {
      ws.send(
        JSON.stringify({
          type: 'room_config',
          peerId: 'server',
          maxPlayers: MAX_HUMANS_PER_ROOM
        })
      );
      ws.send(
        JSON.stringify({
          type: 'welcome_sync',
          peerId: 'server',
          targetId: peerId,
          sharedVars: Array.from(room.sharedVars.entries()),
          placedBlocks: room.placedBlocks.slice(-MAX_PLACED_BLOCKS)
        })
      );
    } catch (_) {}

    return room;
  }

  ws.on('message', (raw) => {
    let pkt;
    try {
      pkt = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }
    if (!pkt || typeof pkt !== 'object') return;
    if (pkt.type === 'ws_keepalive') return;

    if (pkt.type === 'join_room' || !currentRoom) {
      const targetRoom = pkt.room || initRoomParam || 'arena_1';
      const attached = attachToRoom(targetRoom, pkt);
      if (!attached) return;
      if (pkt.type === 'join_room') return;
    }

    if (pkt.name) currentName = String(pkt.name).slice(0, 32);
    const clientEntry = currentRoom.clients.get(currentPeerId);
    if (clientEntry) {
      clientEntry.name = currentName;
      if (pkt.team) clientEntry.team = pkt.team;
      if (pkt.color) clientEntry.color = pkt.color;
    }

    if (pkt.type === 'shared_var' && pkt.key) {
      currentRoom.sharedVars.set(String(pkt.key), pkt.value);
    } else if (pkt.type === 'world_action' && pkt.actionType === 'placeBlock' && pkt.data) {
      currentRoom.placedBlocks.push(pkt.data);
      if (currentRoom.placedBlocks.length > MAX_PLACED_BLOCKS) {
        currentRoom.placedBlocks.shift();
      }
    }

    broadcast(currentRoom, pkt, ws);
  });

  const cleanup = () => {
    if (!currentRoom || !currentPeerId) return;
    const removed = currentRoom.clients.get(currentPeerId);
    if (removed && removed.ws === ws) {
      currentRoom.clients.delete(currentPeerId);
      broadcast(currentRoom, {
        type: 'leave',
        peerId: currentPeerId,
        name: currentName
      });
      if (currentRoom.clients.size === 0) {
        rooms.delete(currentRoom.id);
      }
    }
    currentRoom = null;
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);
});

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

server.listen(PORT, () => {
  console.log(`T-GUNS Multiplayer WSS Server listening on port ${PORT}`);
});
