// Renderer-only dev server. Runs the full UI in a browser with localStorage
// persistence and the local scorer — handy for design iteration.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/renderer',
  plugins: [react()],
  server: { port: 5199 }
})
