import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// SINGLE=1 inlines everything into one index.html (for sharing as a single page).
export default defineConfig({
  plugins: [react(), ...(process.env.SINGLE ? [viteSingleFile()] : [])],
  build: process.env.SINGLE
    ? {}
    : {
        // Recharts (~460 kB) ships in the lazy Simulator chunk.
        rollupOptions: {
          output: {
            // React gets its own chunk so the lazy Simulator chunk doesn't drag charts into first load.
            manualChunks: (id) => (/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : undefined),
          },
        },
      },
});
