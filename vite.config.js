import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, mode }) => {
  // Vite keeps a NODE_ENV that is already set. With NODE_ENV=test, as in the
  // pre-deploy check, it would bundle development React, which loads every
  // page's data twice and is not what members get.
  if (command === 'build' && mode === 'production')
    process.env.NODE_ENV = 'production'

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': 'http://localhost:8787',
        '/ics': 'http://localhost:8787',
        '/og': 'http://localhost:8787',
        '/healthz': 'http://localhost:8787',
      },
    },
  }
})
