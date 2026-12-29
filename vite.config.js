import { defineConfig } from 'vite';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

export default defineConfig({
  base: './',
  server: { port: 5199, strictPort: true },
  optimizeDeps: { include: ['three/addons/loaders/GLTFLoader.js', 'three/addons/libs/meshopt_simplifier.module.js', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/geometries/RoundedBoxGeometry.js'] },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  plugins: [{ name: 'manifest', closeBundle() { copyFileSync('opengame.json', 'dist/opengame.json'); for (const n of readdirSync('dist/gun')) if (n.endsWith('.bin')) { const b = readFileSync('dist/gun/' + n); if (b[0] !== 31 || b[1] !== 139) writeFileSync('dist/gun/' + n, gzipSync(b, { level: 9 })); } } }],
});
