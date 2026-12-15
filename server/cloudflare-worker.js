import { DurableObject } from 'cloudflare:workers';

const MAX_HUMANS_PER_ROOM = 16;
const MAX_PLACED_BLOCKS = 80;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const room = (url.searchParams.get('room') || 'arena_1')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .slice(0, 32) || 'arena-1';

      const id = env.GAME_ROOM.idFromName(room);
      const stub = env.GAME_ROOM.get(id);
      return stub.fetch(request);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        game: 'T-GUNS Online (Cloudflare Durable Objects)',
        wsUsage: 'wss://<your-worker>.workers.dev/?room=arena_1'
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders }
      }
    );
  }
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sharedVars = new Map();
    this.placedBlocks = [];
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const activeCount = this.ctx.getWebSockets().length;
    const url = new URL(request.url);
    const peerId = url.searchParams.get('peerId') || `p_${Math.random().toString(36).slice(2, 8)}`;
    const playerName = (url.searchParams.get('name') || 'Oyuncu').slice(0, 32);

    if (activeCount >= MAX_HUMANS_PER_ROOM) {
      server.accept();
      server.send(JSON.stringify({ type: 'room_full', targetId: peerId, maxPlayers: MAX_HUMANS_PER_ROOM }));
      server.close(1008, 'Room full');
      return new Response(null, { status: 101, webSocket: client });
    }

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ peerId, name: playerName });

    server.send(JSON.stringify({ type: 'room_config', peerId: 'server', maxPlayers: MAX_HUMANS_PER_ROOM }));
    server.send(
      JSON.stringify({
        type: 'welcome_sync',
        peerId: 'server',
        targetId: peerId,
        sharedVars: Array.from(this.sharedVars.entries()),
        placedBlocks: this.placedBlocks.slice(-MAX_PLACED_BLOCKS)
      })
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string') return;
    let pkt;
    try {
      pkt = JSON.parse(message);
    } catch (_) {
      return;
    }
    if (!pkt || pkt.type === 'ws_keepalive') return;

    const meta = ws.deserializeAttachment() || {};
    if (pkt.type === 'join_room') {
      ws.serializeAttachment({
        peerId: pkt.peerId || meta.peerId,
        name: String(pkt.name || meta.name || 'Oyuncu').slice(0, 32)
      });
      return;
    }

    if (pkt.peerId || pkt.name) {
      ws.serializeAttachment({
        peerId: pkt.peerId || meta.peerId,
        name: String(pkt.name || meta.name || 'Oyuncu').slice(0, 32)
      });
    }

    if (pkt.type === 'shared_var' && pkt.key) {
      this.sharedVars.set(String(pkt.key), pkt.value);
    } else if (pkt.type === 'world_action' && pkt.actionType === 'placeBlock' && pkt.data) {
      this.placedBlocks.push(pkt.data);
      if (this.placedBlocks.length > MAX_PLACED_BLOCKS) this.placedBlocks.shift();
    }

    const raw = JSON.stringify(pkt);
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws) {
        try {
          other.send(raw);
        } catch (_) {}
      }
    }
  }

  async webSocketClose(ws) {
    const meta = ws.deserializeAttachment() || {};
    if (!meta.peerId) return;
    const leaveMsg = JSON.stringify({
      type: 'leave',
      peerId: meta.peerId,
      name: meta.name || meta.peerId
    });
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws) {
        try {
          other.send(leaveMsg);
        } catch (_) {}
      }
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}
