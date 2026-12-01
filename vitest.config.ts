import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/**/*.test.ts', 'audio-core/tests/**/*.test.ts'], testTimeout: 120_000, environment: 'node' },
});
