// Test only: two tabs of this page play one match through a BroadcastChannel standing in for the relay.
const CODE = 'TESTAA', bc = new BroadcastChannel('tf-relay'); let me = null;
class FakeSocket {
  constructor(url) { me = this; this.make = /make=1/.test(url); this.seat = this.make ? 0 : 1; this.bufferedAmount = 0; this.sent = this.got = this.bytes = 0; setTimeout(() => { if (!this.make) bc.postMessage({ ctl: { t: 'join', seat: 1 } }); this.onmessage?.({ data: JSON.stringify({ t: 'welcome', seat: this.seat, host: 0, code: CODE }) }); }, 5); }
  send(d) { if (typeof d === 'string') return; const u = new Uint8Array(d); const dest = u[0]; u[0] = this.seat; this.sent++; this.bytes += u.length; bc.postMessage({ dest, data: u.buffer }); }
  close() { this.dead = true; }
}
bc.onmessage = (e) => { const q = me; if (!q || q.dead) return; const m = e.data; if (m.ctl) { if (q.make) q.onmessage?.({ data: JSON.stringify(m.ctl) }); return; } if (m.dest === 255 || m.dest === q.seat || (m.dest === 254 && q.make)) { q.got++; q.onmessage?.({ data: m.data }); } };
const ch = new MessageChannel(); let wake = null; ch.port1.onmessage = () => wake?.(); const tick = () => new Promise((r) => { wake = r; ch.port2.postMessage(0); });
/** net('host', map) or net('join'). Then run(seconds, fn) drives frames in real time even in a hidden tab. */
export async function net(t, role, map = 'kolvik') {
  const g = t.game; window.WebSocket = FakeSocket; g.input.lock = () => { g.input.locked = g.input.soft = true; }; g.input.lock(); if (g.state !== 'menu') g.leave(); const o = { difficulty: 0.5, ff: true, sky: 'clear', name: role === 'host' ? 'Hosty' : 'Guesty', url: 'x', map };
  if (role === 'host') { await g.host('short', o); g.begin(); } else await g.join(CODE, o);
  t.run = async (sec, fn) => { const t0 = performance.now(); let last = t0; while (performance.now() - t0 < sec * 1000) { const n = performance.now(); if (n - last > 15) { g.frame(Math.min(0.05, (n - last) / 1000)); last = n; fn?.((n - t0) / 1000); } await tick(); } }; t.sock = me; return g.state;
}
