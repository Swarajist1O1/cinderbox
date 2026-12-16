#!/usr/bin/env node
/* Cinderbox server: serves the game and runs a small multiplayer relay, with no dependencies.
   Players whose networks block direct peer-to-peer links (mobile data, campus or office Wi-Fi,
   two players behind one router) connect through this relay instead. Everyone must open the game
   from this server, e.g. through a tunnel or a Node host.

   node server.js              -> http://127.0.0.1:8080
   PORT=3000 HOST=0.0.0.0 node server.js

   Relay protocol (WebSocket at /relay, binary frames): [u32 LE peer id][u8 kind][payload]
   kind 0 = JSON, 1 = gzipped JSON, 2 = connected, 3 = disconnected, 4 = error (payload: reason).
   The host connects with ?host=CODE and every frame it sends names a client; clients connect
   with ?join=CODE and their frames reach the host stamped with their id. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = +(process.env.PORT || process.argv[2] || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;
const MAX_MSG = 8 << 20, MAX_ROOMS = 500, MAX_CLIENTS = 8;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };

// ---------- static files: only index.html and vendor/ are ever served ----------
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  if (p === '/') p = '/index.html';
  const rel = path.posix.normalize(p).replace(/^\/+/, '');
  const ok = (rel === 'index.html' || rel.startsWith('vendor/')) && !rel.split('/').some(s => s.startsWith('.'));
  if (!ok || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
  const file = path.join(ROOT, rel);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': rel === 'index.html' ? 'no-cache' : 'max-age=3600' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  });
});

// ---------- minimal WebSocket (RFC 6455) ----------
function frame(op, data) {
  const n = data.length;
  let h;
  if (n < 126) { h = Buffer.alloc(2); h[1] = n; }
  else if (n < 65536) { h = Buffer.alloc(4); h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[1] = 127; h.writeUInt32BE(Math.floor(n / 2 ** 32), 2); h.writeUInt32BE(n >>> 0, 6); }
  h[0] = 0x80 | op;
  return Buffer.concat([h, data]);
}
function accept(sock, head) {
  const ws = { open: true, onmsg: null, onclose: null };
  let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0), frags = null, fragLen = 0;
  const finish = () => {
    if (!ws.open) return;
    ws.open = false; clearInterval(ping);
    if (ws.onclose) ws.onclose();
  };
  ws.send = data => { if (ws.open && sock.writable) sock.write(frame(2, data)); };
  ws.close = (code = 1000) => {
    if (!ws.open) return;
    const b = Buffer.alloc(2); b.writeUInt16BE(code);
    try { sock.write(frame(8, b)); sock.end(); } catch (e) {}
    setTimeout(() => sock.destroy(), 2000).unref();
    finish();
  };
  const parse = () => {
    while (ws.open && buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80;
      let n = buf[1] & 127, off = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); off = 4; }
      else if (n === 127) { if (buf.length < 10) return; if (buf.readUInt32BE(2)) { ws.close(1009); return; } n = buf.readUInt32BE(6); off = 10; }
      if (!masked) { ws.close(1002); return; }
      if (n > MAX_MSG || fragLen + n > MAX_MSG) { ws.close(1009); return; }
      if (buf.length < off + 4 + n) return;
      const mask = buf.subarray(off, off + 4), p = Buffer.from(buf.subarray(off + 4, off + 4 + n));
      for (let i = 0; i < n; i++) p[i] ^= mask[i & 3];
      buf = buf.subarray(off + 4 + n);
      if (op === 8) { ws.close(); return; }
      if (op === 9) { sock.write(frame(10, p)); continue; }
      if (op === 10) continue;
      if (op === 0) {
        if (!frags) { ws.close(1002); return; }
        frags.push(p); fragLen += n;
        if (fin) { const m = Buffer.concat(frags); frags = null; fragLen = 0; if (ws.onmsg) ws.onmsg(m); }
        continue;
      }
      if (op === 1 || op === 2) {
        if (fin) { if (ws.onmsg) ws.onmsg(p); } else { frags = [p]; fragLen = n; }
        continue;
      }
      ws.close(1002); return;
    }
  };
  sock.setNoDelay(true);
  sock.on('data', d => { buf = buf.length ? Buffer.concat([buf, d]) : d; parse(); });
  sock.on('close', finish);
  sock.on('error', finish);
  const ping = setInterval(() => { if (ws.open && sock.writable) sock.write(frame(9, Buffer.alloc(0))); }, 20000);
  return ws;
}

// ---------- relay rooms ----------
const rooms = new Map(); // code -> {host, clients: Map<id, ws>, next}
const okCode = c => /^[A-Z0-9]{4,8}$/.test(c || '');
function hdr(id, kind, body) {
  const b = Buffer.alloc(5 + (body ? body.length : 0));
  b.writeUInt32LE(id, 0); b[4] = kind; if (body) body.copy(b, 5);
  return b;
}
const fail = (ws, why) => { ws.send(hdr(0, 4, Buffer.from(why))); ws.close(); };

server.on('upgrade', (req, sock, head) => {
  let u;
  try { u = new URL(req.url, 'http://x'); } catch (e) { sock.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  if (!u.pathname.endsWith('/relay') || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return;
  }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  const ws = accept(sock, head);
  const host = u.searchParams.get('host'), join = u.searchParams.get('join');

  if (okCode(host)) {
    if (rooms.has(host)) return fail(ws, 'taken');
    if (rooms.size >= MAX_ROOMS) return fail(ws, 'busy');
    const room = { host: ws, clients: new Map(), next: 1 };
    rooms.set(host, room);
    ws.send(hdr(0, 2));
    log('room ' + host + ' opened (' + rooms.size + ' open)');
    ws.onmsg = m => {
      if (m.length < 5) return;
      const id = m.readUInt32LE(0), kind = m[4], c = room.clients.get(id);
      if (!c) return;
      if (kind === 3) { room.clients.delete(id); c.close(); return; }
      if (kind === 0 || kind === 1) { m.writeUInt32LE(0, 0); c.send(m); }
    };
    ws.onclose = () => {
      if (rooms.get(host) === room) rooms.delete(host);
      for (const c of room.clients.values()) c.close();
      room.clients.clear();
      log('room ' + host + ' closed');
    };
  } else if (okCode(join)) {
    const room = rooms.get(join);
    if (!room) return fail(ws, 'nohost');
    if (room.clients.size >= MAX_CLIENTS) return fail(ws, 'full');
    const id = room.next++;
    room.clients.set(id, ws);
    ws.send(hdr(0, 2));
    room.host.send(hdr(id, 2));
    log('room ' + join + ': player ' + id + ' joined through the relay');
    ws.onmsg = m => {
      if (m.length < 5 || (m[4] !== 0 && m[4] !== 1)) return;
      m.writeUInt32LE(id, 0); room.host.send(m);
    };
    ws.onclose = () => {
      if (room.clients.get(id) !== ws) return;
      room.clients.delete(id); room.host.send(hdr(id, 3));
    };
  } else ws.close(1008);
});

function log(s) { if (!process.env.QUIET) console.log(new Date().toISOString().slice(11, 19) + ' ' + s); }
server.listen(PORT, HOST, () => log('Cinderbox on http://' + (HOST === '0.0.0.0' ? '127.0.0.1' : HOST) + ':' + PORT + '/  (relay at /relay)'));
