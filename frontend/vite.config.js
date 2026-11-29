import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev/preview proxy must point at a backend running the current code.
// Port 8000 may be held by an older server process; 8001 is the current default.
const apiTarget = process.env.SF_API_TARGET || 'http://127.0.0.1:8001'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiTarget,
      '/samples': apiTarget,
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': apiTarget,
      '/samples': apiTarget,
    },
  },
})
