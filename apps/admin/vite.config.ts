import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // Must come before the React plugin.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  // Import aliases come from the tsconfig "paths" (e.g. @/ → src/).
  resolve: { tsconfigPaths: true },
  server: {
    port: 5173,
    strictPort: true,
    // Same as nginx in production (deploy/nginx/admin.conf): /api/* goes to
    // the API, so the browser sees one origin and sends the session cookie.
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
