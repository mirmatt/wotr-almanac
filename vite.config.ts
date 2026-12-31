import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the build also works under a subfolder (GitHub Pages serves it from /wotr-almanac/).
  base: './',
  plugins: [react(), tailwindcss()],
  // The spell data (src/data/spells.json) is bundled with the app, so the main chunk is large on purpose.
  build: { chunkSizeWarningLimit: 1500 },
})
