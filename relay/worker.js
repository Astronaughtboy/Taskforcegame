// TASKFORCE relay for Cloudflare Workers. One Durable Object per match passes messages between its players;
// one more keeps the list of open public matches. Same rules and wire format as server/host.mjs.
import { ALL, HOST, LIMITS, MAX_SEATS, VERSION, makeCode, validCode } from '../src/protocol.js';

const MAX_MSG = 25000, QUIET = 100000, CHECK = 30000; // ms: a line silent this long is closed; how often that is checked
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const allowed = (env, origin) => !!origin && String(env.ALLOW || '').split(',').map((s) => s.trim()).filter(Boolean).includes(origin);
const room = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code)), list = (env) => env.LIST.get(env.LIST.idFromName('list'));

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin');
    if (url.pathname === '/') return new Response('TASKFORCE relay is running.');
    if (!allowed(env, origin)) return new Response('Forbidden', { status: 403 }); // only the game's own page
    if (url.pathname === '/quick') return new Response(await (await list(env).fetch('https://list/find')).text(), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': origin, vary: 'Origin' } });
    if (!url.pathname.startsWith('/room/') || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Not found', { status: 404 });
    let code = url.pathname.split('/')[2]; const q = url.searchParams;
    if (q.get('v') !== String(VERSION)) return refuse('This page is out of date. Reload it and try again.');
    if (code !== 'NEW') { if (!validCode(code)) return refuse('No match with that code. Check it with the host.'); return room(env, code).fetch(new Request(`https://room/join?code=${code}`, req)); }
    if (q.get('make') !== '1') return refuse('Enter a match code.');
    for (let i = 0; i < 5; i++) { code = makeCode(rnd); const r = await room(env, code).fetch(new Request(`https://room/open?code=${code}&pub=${q.get('pub') === '1' ? 1 : 0}`, req)); if (r.status !== 409) return r; }
    return refuse('The server is busy. Try again.');
  },
};
/** Browsers hide the reason for a refused upgrade, so open the line, say why, and close it. */
function refuse(why) { const [client, server] = Object.values(new WebSocketPair()); server.accept(); server.send(JSON.stringify({ t: 'no', why })); server.close(1000); return new Response(null, { status: 101, webSocket: client }); }

/** One match. What must outlive a sleep sits on each socket: { seat, host, code, pub }. */
export class Room {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.seats = new Map(); this.host = -1; this.code = null; this.pub = false; this.seen = new Map(); this.rate = new Map();
    for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (!a) continue; this.seats.set(a.seat, ws); this.code = a.code; this.pub = a.pub; if (a.host) this.host = a.seat; }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking this object, and free
  }
  async fetch(req) {
    const url = new URL(req.url), code = url.searchParams.get('code');
    if (url.pathname === '/count') return new Response(String(this.seats.size));
    const make = url.pathname === '/open'; if (make && this.seats.size) return new Response(null, { status: 409 });
    if (!make && !this.seats.size) return refuse('No match with that code. Check it with the host.');
    if (this.seats.size >= MAX_SEATS) return refuse('That match is full.');
    if (make) { this.code = code; this.pub = url.searchParams.get('pub') === '1'; }
    let seat = 0; while (this.seats.has(seat)) seat++; if (make) this.host = seat;
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws); this.seats.set(seat, ws); this.seen.set(seat, Date.now()); this.rate.delete(seat); this.mark(seat);
    this.text(ws, { t: 'welcome', seat, host: this.host, code: this.code }); this.tell({ t: 'join', seat }, seat);
    if (make) { await this.ctx.storage.setAlarm(Date.now() + CHECK); if (this.pub) await this.listed('add'); }
    return new Response(null, { status: 101, webSocket: client });
  }
  mark(seat) { this.seats.get(seat)?.serializeAttachment({ seat, host: seat === this.host, code: this.code, pub: this.pub }); }
  text(ws, o) { this.raw(ws, JSON.stringify(o)); }
  raw(ws, d) { try { ws.send(d); } catch { /* closing: its close event follows */ } }
  tell(o, but = -1) { const s = JSON.stringify(o); for (const [k, ws] of this.seats) if (k !== but) this.raw(ws, s); }
  newHost(not) { const s = [...this.seats.keys()].find((k) => k !== not); if (s === undefined) return; const was = this.host; this.host = s; this.mark(was); this.mark(s); this.tell({ t: 'host', seat: s }); }
  async listed(what) { try { await list(this.env).fetch(`https://list/${what}?code=${this.code}`, { method: 'POST' }); } catch { /* quick match only */ } }
  webSocketMessage(ws, data) {
    const seat = ws.deserializeAttachment()?.seat; if (seat === undefined || this.seats.get(seat) !== ws) return; const now = Date.now(); this.seen.set(seat, now);
    if (typeof data === 'string') { if (data.length > 200) return; let m; try { m = JSON.parse(data); } catch { return; } if (m?.t === 'away' && seat === this.host && this.seats.size > 1) this.newHost(seat); return; }
    if (data.byteLength > MAX_MSG) { ws.close(1009); return; } const b = new Uint8Array(data); if (b.length < 2) return;
    const dest = b[0], kind = b[1], L = LIMITS[kind]; if (!L || b.length - 2 > L.bytes || (L.host && seat !== this.host)) return;
    let R = this.rate.get(seat); if (!R) this.rate.set(seat, R = {}); const c = R[kind] ||= { t: now, n: L.rate }; c.n = Math.min(L.rate, c.n + (now - c.t) * L.rate / 1000); c.t = now; if (c.n < 1) return; c.n--;
    b[0] = seat; if (dest === ALL) { for (const [s, p] of this.seats) if (s !== seat) this.raw(p, b); } else { const s = dest === HOST ? this.host : dest, p = this.seats.get(s); if (p && s !== seat) this.raw(p, b); }
  }
  async leave(ws) {
    const seat = ws.deserializeAttachment()?.seat; if (seat === undefined || this.seats.get(seat) !== ws) return; this.seats.delete(seat); this.seen.delete(seat); this.rate.delete(seat);
    if (!this.seats.size) { this.host = -1; await this.ctx.storage.deleteAlarm(); if (this.pub) await this.listed('drop'); return; }
    if (this.host === seat) this.newHost(seat); this.tell({ t: 'leave', seat });
  }
  async webSocketClose(ws) { try { ws.close(1000); } catch { /* already closed */ } await this.leave(ws); }
  async webSocketError(ws) { await this.leave(ws); }
  /** Close lines that went silent without saying goodbye. */
  async alarm() {
    const now = Date.now(); for (const [seat, ws] of [...this.seats]) { if (!this.seen.has(seat)) this.seen.set(seat, now); const last = Math.max(this.seen.get(seat), this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0); if (now - last > QUIET) { try { ws.close(1001); } catch { /* gone */ } await this.leave(ws); } }
    if (this.seats.size) await this.ctx.storage.setAlarm(now + CHECK);
  }
}

/** Codes of open public matches, for Quick match. */
export class List {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(req) {
    const url = new URL(req.url), code = url.searchParams.get('code'), was = (await this.ctx.storage.get('open')) || [];
    if (url.pathname === '/add') { await this.ctx.storage.put('open', [...was.filter((c) => c !== code), code].slice(-50)); return new Response('ok'); }
    if (url.pathname === '/drop') { await this.ctx.storage.put('open', was.filter((c) => c !== code)); return new Response('ok'); }
    let found = null; const dead = []; for (const c of was.slice(0, 20)) { const n = Number(await (await room(this.env, c).fetch('https://room/count')).text()); if (!n) dead.push(c); else if (n < MAX_SEATS) { found = c; break; } }
    if (dead.length) { const now = (await this.ctx.storage.get('open')) || []; await this.ctx.storage.put('open', now.filter((c) => !dead.includes(c))); } return Response.json({ code: found });
  }
}
