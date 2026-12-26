import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// Local configuration. The original Figma Make plugins and `.figma/make/site.json` are not
// needed on your own computer, so they are removed. Tests are configured in vitest.config.ts.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: 'localhost', // only reachable from this computer; your data never leaves it
    port: Number(process.env.PORT) || 5173,
    strictPort: true,
    open: true,
  },
  preview: {
    host: 'localhost',
    port: Number(process.env.PORT) || 4173,
  },
})
