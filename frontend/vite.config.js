import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss()],
  build: { assetsInlineLimit: 0 },
  server: {
    host: '0.0.0.0',
    proxy: { '/api': 'http://localhost:3000' },
  },
})
