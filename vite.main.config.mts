import { defineConfig } from 'vite';

// Native modules (node-screenshots and its per-platform packages) can't be bundled:
// leave them as runtime requires so they load from node_modules / asar-unpacked.
export default defineConfig({
  build: {
    rollupOptions: {
      external: ['node-screenshots', /^node-screenshots-(darwin|win32|linux)-/],
    },
  },
});
