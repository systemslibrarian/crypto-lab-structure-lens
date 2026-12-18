// `defineConfig` comes from vitest/config so the `test` block typechecks under
// `tsc --noEmit` (Vite's own config type has no `test` key).
import { defineConfig, configDefaults } from 'vitest/config'

export default defineConfig({
  // The real repo name. A wrong base 404s every asset under the Pages subpath.
  base: '/crypto-lab-structure-lens/',
  // NOT the default node_modules/.vite: scripts/mutations.mjs copies this repo
  // to a temp directory and symlinks node_modules back here, so the default
  // would put every copy's Vite preview lock in ONE shared directory and each
  // mutant's preview would refuse to start behind the previous one's lock.
  cacheDir: '.vite-cache',
  build: { target: 'es2022', sourcemap: true },
  test: {
    // Keep Playwright specs out of Vitest (template section 1).
    include: ['src/**/*.test.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**'],
    testTimeout: 120_000,
  },
  preview: { port: 4692, strictPort: true },
})
