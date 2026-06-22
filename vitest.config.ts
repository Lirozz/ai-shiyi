import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'vitest/config';
import path from 'node:path';

// 测试连独立的 Neon 测试库（会被 truncate），与开发库隔离。
loadEnv({ path: '.env.test' });

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
