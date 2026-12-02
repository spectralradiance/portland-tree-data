import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

// `npm run dev` serves the UI on Vite and proxies /data to the Express
// server (`$env:PORT=3001; npm run serve`), which streams data/output.
export default defineConfig(({ mode }) => {
  // Optional: CARTO_API_KEY in the repo-root .env switches the basemap to
  // CARTO Voyager.  Without it the viewer uses Esri's light gray canvas.
  const { CARTO_API_KEY = '' } = loadEnv(mode, projectRoot, ['CARTO_API_KEY']);
  return {
    publicDir: false,
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_CARTO_API_KEY': JSON.stringify(CARTO_API_KEY),
    },
    server: {
      proxy: {
        '/data': 'http://localhost:3001',
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('leaflet')) return 'maps';
            if (id.includes('chart.js')) return 'charts';
            return undefined;
          },
        },
      },
    },
  };
});
