import { defineConfig } from 'vitest/config'

// Test settings live here, separate from vite.config.ts (which only runs the app).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test-setup.ts'],
    testTimeout: 30_000,
  },
})
