import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// CSV date normalisation goes through Date#toISOString, which is TZ-sensitive.
// Pin to UTC to match production (Railway).
process.env.TZ = 'UTC'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
