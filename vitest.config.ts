import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    setupFiles: ['./tests/setup.ts'],
    // Experimental worktrees keep stale snapshots of this suite; Vitest's
    // default exclude covers only node_modules and .git.
    exclude: [...configDefaults.exclude, '**/.worktrees/**', '**/.dsh-patched/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 75,
        statements: 85,
      },
    },
  },
})
