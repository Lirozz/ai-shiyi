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
    // DB 测试共用同一个 Neon 测试库，每个文件 beforeEach 都 TRUNCATE。
    // 必须串行跑文件，否则并行 truncate 会互相清掉对方的数据导致 flaky。
    fileParallelism: false,
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
