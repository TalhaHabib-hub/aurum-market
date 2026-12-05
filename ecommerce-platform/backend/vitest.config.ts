import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', include: ['src/tests/**/*.test.ts'], globalSetup: ['src/tests/globalSetup.ts'], setupFiles: ['src/tests/env.ts'], testTimeout: 30000, hookTimeout: 120000, fileParallelism: false, pool: 'forks' } });
