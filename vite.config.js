import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Base path is a single variable: HIFZ_BASE (default "/full/"). Moving the app to the
// site root later = build with HIFZ_BASE=/ . The router basename is derived from
// import.meta.env.BASE_URL, so nothing else needs to change.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'HIFZ_')
  const base = process.env.HIFZ_BASE ?? env.HIFZ_BASE ?? '/full/'
  return {
    base,
    plugins: [react()],
    build: { target: 'es2022', sourcemap: false },
    test: { environment: 'node', include: ['src/**/*.test.js'] },
  }
})
