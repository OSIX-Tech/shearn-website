/// <reference types="vitest" />
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // scripts/*.test.mjs usan el ejecutor de Node (node --test), no vitest
    exclude: [...configDefaults.exclude, 'scripts/**'],
  },
})
