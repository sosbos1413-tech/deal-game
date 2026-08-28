// خادم «صفقة» — HTTP + SSE، بدون أي dependencies
// السيرفر هو مصدر الحقيقة الوحيد (القسم 48)
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MAX_PLAYERS, Room } from './room.mjs';
import { makeRoomCode } from './util.mjs';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const TICK_MS = 200;
const PING_MS = 3000; // نبضة حياة للعميل
const ROOM_TTL_MS = 15 * 60 * 1000;

/** @type {Map<string, Room>} */
const rooms = new Map();
/** @type {Map<string, {code:string, playerId:string}>} */
const sessions = new Map();
/** @type {Map<string, Set<{res:any, playerId:string}>>} */
const streams = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('payload too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

function resolveSession(token) {
  const session = sessions.get(String(token || ''));
  if (!session) return null;
  const room = rooms.get(session.code);
  if (!room) return null;
  const player = room.players.get(session.playerId);
  if (!player) return null;
  return { room, player };
}

// ————————————————————— SSE —————————————————————

function streamsFor(code) {
  if (!streams.has(code)) streams.set(code, new Set());
  return streams.get(code);
}

function pushTo(client, room) {
  const snapshot = room.snapshotFor(client.playerId);
  if (!snapshot) return;
  client.res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
}

function broadcast(room) {
  for (const client of streamsFor(room.code)) {
    try {
      pushTo(client, room);
    } catch {
      /* العميل انقطع — يُنظَّف عند close */
    }
  }
}

function handleStream(req, res, url) {
  const session = resolveSession(url.searchParams.get('token'));
  if (!session) return sendJson(res, 401, { error: 'جلسة غير صالحة' });

  const { room, player } = session;
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write('retry: 1500\n\n');

  const client = { res, playerId: player.id };
  streamsFor(room.code).add(client);

  player.connected = true;
  player.lastSeen = Date.now();
  room.touch();
  pushTo(client, room);

  const cleanup = () => {
    streamsFor(room.code).delete(client);
    // حالة اللاعب تبقى محفوظة — لا تُسرق أمواله بسبب الانقطاع (القسم 48)
    const stillOpen = [...streamsFor(room.code)].some((c) => c.playerId === player.id);
    if (!stillOpen) {
      player.connected = false;
      player.lastSeen = Date.now();
      room.touch();
    }
  };

  req.on('close', cleanup);
  req.on('error', cleanup);
}

// ————————————————————— API —————————————————————

async function handleApi(req, res, url) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
  const body = await readBody(req);

  if (url.pathname === '/api/create') {
    let code = makeRoomCode();
    let guard = 0;
    while (rooms.has(code) && guard++ < 50) code = makeRoomCode();

    const room = new Room(code);
    rooms.set(code, room);
    const { player, error } = room.addPlayer(body.name);
    if (error) return sendJson(res, 400, { error });

    sessions.set(player.token, { code, playerId: player.id });
    return sendJson(res, 200, { code, playerId: player.id, token: player.token });
  }

  if (url.pathname === '/api/join') {
    const code = String(body.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return sendJson(res, 404, { error: 'لا توجد غرفة بهذا الكود' });
    if (room.phase !== 'lobby') return sendJson(res, 400, { error: 'المباراة بدأت بالفعل' });
    if (room.players.size >= MAX_PLAYERS) return sendJson(res, 400, { error: 'الغرفة ممتلئة' });

    const { player, error } = room.addPlayer(body.name);
    if (error) return sendJson(res, 400, { error });

    sessions.set(player.token, { code, playerId: player.id });
    return sendJson(res, 200, { code, playerId: player.id, token: player.token });
  }

  if (url.pathname === '/api/action') {
    const session = resolveSession(body.token);
    if (!session) return sendJson(res, 401, { error: 'جلسة غير صالحة' });
    const result = session.room.handleAction(session.player, String(body.type || ''), body.payload || {});
    if (result?.error) return sendJson(res, 400, result);
    // ردّ فوري بأحدث حالة حتى لا ينتظر اللاعب دورة الـtick
    broadcast(session.room);
    return sendJson(res, 200, { ok: true, ...result });
  }

  return sendJson(res, 404, { error: 'not found' });
}

// ————————————————————— static —————————————————————

async function serveStatic(req, res, url) {
  let pathname = url.pathname === '/' ? '/index.html' : url.pathname;
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(PUBLIC_DIR, safe);
  if (!filePath.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'forbidden' });

  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(data);
  } catch {
    // أي مسار غير معروف يرجع للتطبيق (SPA)
    try {
      const html = await readFile(join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'content-type': MIME['.html'] });
      res.end(html);
    } catch {
      sendJson(res, 404, { error: 'not found' });
    }
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      return res.end('ok');
    }
    if (url.pathname === '/api/stream') return handleStream(req, res, url);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error('request failed', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'server error' });
  }
});

// ————————————————————— حلقة اللعبة —————————————————————

let sincePing = 0;

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    room.tick(now);
    if (room.dirty) {
      room.dirty = false;
      broadcast(room);
    }
  }

  // نبضة دورية: تبقي الاتصال حيًا عبر الوسطاء، وتعطي العميل إشارة يقيس بها
  // أن الوصلة ما زالت حية — السوق الهادئ قد لا يرسل أي تحديث لثوانٍ طويلة
  sincePing += TICK_MS;
  if (sincePing >= PING_MS) {
    sincePing = 0;
    const payload = `data: {"type":"ping","t":${now}}\n\n`;
    for (const clients of streams.values()) {
      for (const client of clients) {
        try {
          client.res.write(payload);
        } catch {
          /* يُنظَّف عند close */
        }
      }
    }
  }
}, TICK_MS);

// تنظيف الغرف الخاملة
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const active = streamsFor(code).size > 0;
    if (!active && now - room.lastActivityAt > ROOM_TTL_MS) {
      for (const player of room.players.values()) sessions.delete(player.token);
      rooms.delete(code);
      streams.delete(code);
    }
  }
}, 60000);

function localAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  صفقة — Prototype V0.1');
  console.log(`  محليًا:  http://localhost:${PORT}`);
  for (const address of localAddresses()) {
    console.log(`  الجوالات: http://${address}:${PORT}`);
  }
  console.log('');
});

export { server, rooms, sessions };
