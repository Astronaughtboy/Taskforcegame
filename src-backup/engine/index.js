// Picks the renderer: Ridgeline on WebGPU, WebGL 2 where a browser has none.
import { openGpu } from './gpu.js';
import { fetchScans } from './scans.js';

/** The canvas is not touched until WebGPU has answered, because a canvas keeps the first kind of context it is given. */
export async function createGfx(canvas, settings) {
  const want = new URLSearchParams(location.search).get('gl'); let gpu = null;
  if (want !== 'webgl') gpu = await Promise.race([openGpu(want === 'low'), new Promise((r) => setTimeout(r, 4000, null))]);
  if (gpu) { const { Ridgeline } = await import('./ridgeline.js'); fetchScans(); const r = new Ridgeline(gpu, canvas); gpu.onLost = (m, say) => r.onLost?.(m, say); return r; }
  const { WebGL } = await import('./webgl.js'); fetchScans(); return new WebGL(canvas, settings);
}
