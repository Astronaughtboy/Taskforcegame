import { synth } from './synth.js';
const o = {}; for (const _ of synth(o)); const all = new Set(); const walk = (v) => { if (v instanceof Float32Array) all.add(v.buffer); else if (v && typeof v === 'object') for (const k in v) walk(v[k]); }; walk(o); postMessage(o, [...all]);
