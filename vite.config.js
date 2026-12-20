import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base : "/dpr-analyzer",
  // Plotly's source uses Node's "global", which browsers don't have.
  // Production builds already handle this, so only the dev server needs it.
  optimizeDeps: {
    esbuildOptions: { define: { global: 'globalThis' } },
  },
})
