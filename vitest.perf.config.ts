import { defineConfig } from 'vitest/config'
import path from 'node:path'

/** Live load audit (real upstreams, slow): npm run perf. Kept out of the normal test run. */
export default defineConfig({
  test: { include: ['tests/perf/**/*.perf.ts'], testTimeout: 300_000, reporters: ['default'] },
  resolve: { alias: { '@': path.resolve(__dirname) } },
})
