# 数据库基建 + 自建鉴权 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 ai-shiyi 建立 PostgreSQL 数据库（Prisma 管理全部 8 张表）与自建鉴权（邮箱密码 + Google OAuth + 服务端 session），让用户能注册、登录、登出并在服务端识别当前用户。

**Architecture:** 单体 Next.js（App Router）。Prisma 连 Neon 云 PostgreSQL，schema 即设计文档的 8 张表。鉴权自建：argon2 哈希密码、随机不透明 session token（DB 存其 SHA-256、cookie 存原值 httpOnly）、Arctic 处理 Google OAuth2(PKCE)。数据访问集中在 `src/lib/db` 与 `src/lib/auth`，API Route 只做编排。

**Tech Stack:** Next.js 16、TypeScript、Prisma + @prisma/client、@node-rs/argon2、arctic、node:crypto、Vitest、pnpm、Neon(PostgreSQL)。

上游设计：[../specs/2026-06-13-database-schema-design.md](../specs/2026-06-13-database-schema-design.md)

---

## 范围

**本计划做**：DB 基建（Prisma + 迁移 + 全部 8 表 + 客户端单例 + DB 测试基建）、自建鉴权（密码、session、cookie、当前用户、注册/登录/登出 API、Google OAuth、最小登录/注册页）。

**本计划不做**（后续计划）：对象存储与图片落地、试穿历史的保存/列表/删除、Stripe 订阅与额度。本计划虽建好 `images`/`try_on_jobs`/`subscriptions`/`stripe_webhook_events` 表，但不写其业务逻辑。

## 文件结构

| 文件 | 职责 |
|------|------|
| `prisma/schema.prisma` | 数据源 + 8 表 + 枚举（设计文档的数据契约） |
| `prisma/migrations/**` | 迁移文件（Prisma 生成） |
| `src/lib/db/client.ts` | PrismaClient 单例（避免 dev 连接风暴） |
| `src/lib/db/users.ts` | 用户/OAuth 账号仓储 |
| `src/lib/db/sessions.ts` | session 仓储（创建/校验/失效） |
| `src/lib/auth/password.ts` | argon2 哈希/校验 |
| `src/lib/auth/token.ts` | session token 生成与哈希（纯函数） |
| `src/lib/auth/cookies.ts` | 设置/清除 session cookie |
| `src/lib/auth/current-user.ts` | 服务端读当前用户 |
| `src/lib/auth/google.ts` | Arctic Google OAuth 客户端 |
| `src/app/api/auth/signup/route.ts` | 邮箱密码注册 |
| `src/app/api/auth/login/route.ts` | 邮箱密码登录 |
| `src/app/api/auth/logout/route.ts` | 登出 |
| `src/app/api/auth/google/route.ts` | OAuth 起点（重定向 Google） |
| `src/app/api/auth/google/callback/route.ts` | OAuth 回调（换码、建用户、建会话） |
| `src/app/(auth)/login/page.tsx` | 登录页 |
| `src/app/(auth)/signup/page.tsx` | 注册页 |
| `tests/setup/db.ts` | 测试 DB 清表助手 |
| `tests/db/*.test.ts` | 仓储集成测试 |
| `tests/auth/*.test.ts` | 鉴权单测 + 接口测试 |

## 测试约定

- **纯函数**（password、token）：Vitest 单测，不连库。
- **仓储 / 接口**：集成测试，连 **独立的 Neon 测试库**（`.env.test` 的 `DATABASE_URL`），`beforeEach` truncate 相关表。
- 已有 `vitest.config.ts` 的 `include: ['tests/**/*.test.ts']` 不变；DB 测试通过 `tests/setup/db.ts` 注入。

---

## Phase A：数据库基建

### Task 1：安装 Prisma 与连接配置

**Files:**
- Modify: `package.json`
- Create: `prisma/schema.prisma`（先只数据源）
- Create: `src/lib/db/client.ts`
- Modify: `.env.example`、`.env.local`（手填真实连接串）

- [ ] **Step 1: 安装依赖**

```bash
pnpm add @prisma/client
pnpm add -D prisma
```
Expected: `prisma`/`@prisma/client` 入 `package.json`。

- [ ] **Step 2: 写最小 schema 数据源**

`prisma/schema.prisma`：
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```

- [ ] **Step 3: 配置环境变量**

在 `.env.example` 追加（占位）：
```
# Neon PostgreSQL（DATABASE_URL 走连接池，DIRECT_URL 走直连供迁移）
DATABASE_URL=
DIRECT_URL=
```
在 `.env.local` 填入 Neon 控制台给的真实连接串（pooled 给 DATABASE_URL，direct 给 DIRECT_URL）。`.env.local` 已 git 忽略。

- [ ] **Step 4: Prisma 客户端单例**

`src/lib/db/client.ts`：
```ts
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
```

- [ ] **Step 5: 提交**

```bash
git add package.json pnpm-lock.yaml prisma/schema.prisma src/lib/db/client.ts .env.example
git commit -m "chore: 引入 Prisma 与数据源配置"
```

### Task 2：定义全部 8 张表与枚举

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: 写完整 schema**

将 `prisma/schema.prisma` 的模型部分写为（数据源/generator 保留 Task 1 的）：
```prisma
enum ImageKind {
  person
  garment
  result
}

enum ImageSource {
  upload
  generated
}

enum JobStatus {
  pending
  succeeded
  failed
}

enum GarmentCategory {
  top
  bottom
  dress
}

enum SubStatus {
  trialing
  active
  past_due
  canceled
  incomplete
}

model User {
  id              String          @id @default(uuid()) @db.Uuid
  email           String          @unique
  emailVerifiedAt DateTime?       @map("email_verified_at")
  passwordHash    String?         @map("password_hash")
  displayName     String?         @map("display_name")
  avatarUrl       String?         @map("avatar_url")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")
  deletedAt       DateTime?       @map("deleted_at")

  oauthAccounts   OAuthAccount[]
  sessions        Session[]
  images          Image[]
  tryOnJobs       TryOnJob[]
  subscription    Subscription?

  @@map("users")
}

model OAuthAccount {
  id                String   @id @default(uuid()) @db.Uuid
  userId            String   @map("user_id") @db.Uuid
  provider          String
  providerAccountId String   @map("provider_account_id")
  createdAt         DateTime @default(now()) @map("created_at")

  user              User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@map("oauth_accounts")
}

model Session {
  id           String   @id @default(uuid()) @db.Uuid
  userId       String   @map("user_id") @db.Uuid
  sessionToken String   @unique @map("session_token")
  expiresAt    DateTime @map("expires_at")
  createdAt    DateTime @default(now()) @map("created_at")

  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("sessions")
}

model Image {
  id          String      @id @default(uuid()) @db.Uuid
  userId      String?     @map("user_id") @db.Uuid
  kind        ImageKind
  source      ImageSource
  storageKey  String      @map("storage_key")
  contentType String      @map("content_type")
  byteSize    Int         @map("byte_size")
  width       Int?
  height      Int?
  createdAt   DateTime    @default(now()) @map("created_at")
  deletedAt   DateTime?   @map("deleted_at")

  user        User?       @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("images")
}

model TryOnJob {
  id             String           @id @default(uuid()) @db.Uuid
  userId         String?          @map("user_id") @db.Uuid
  anonymousId    String?          @map("anonymous_id") @db.Uuid
  status         JobStatus
  provider       String
  model          String?
  category       GarmentCategory?
  personImageId  String?          @map("person_image_id") @db.Uuid
  garmentImageId String?          @map("garment_image_id") @db.Uuid
  resultImageId  String?          @map("result_image_id") @db.Uuid
  errorCode      String?          @map("error_code")
  latencyMs      Int?             @map("latency_ms")
  createdAt      DateTime         @default(now()) @map("created_at")
  completedAt    DateTime?        @map("completed_at")
  deletedAt      DateTime?        @map("deleted_at")

  user           User?            @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt(sort: Desc)])
  @@index([anonymousId, createdAt])
  @@map("try_on_jobs")
}

model Subscription {
  id                   String    @id @default(uuid()) @db.Uuid
  userId               String    @unique @map("user_id") @db.Uuid
  stripeCustomerId     String    @map("stripe_customer_id")
  stripeSubscriptionId String?   @map("stripe_subscription_id")
  plan                 String
  status               SubStatus
  currentPeriodStart   DateTime? @map("current_period_start")
  currentPeriodEnd     DateTime? @map("current_period_end")
  cancelAtPeriodEnd    Boolean   @default(false) @map("cancel_at_period_end")
  createdAt            DateTime  @default(now()) @map("created_at")
  updatedAt            DateTime  @updatedAt @map("updated_at")

  user                 User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("subscriptions")
}

model StripeWebhookEvent {
  id          String    @id
  type        String
  receivedAt  DateTime  @default(now()) @map("received_at")
  processedAt DateTime? @map("processed_at")

  @@map("stripe_webhook_events")
}
```

- [ ] **Step 2: 校验 schema 合法**

Run: `pnpm prisma validate`
Expected: `The schema at prisma\schema.prisma is valid 🚀`

- [ ] **Step 3: 提交**

```bash
git add prisma/schema.prisma
git commit -m "feat: Prisma schema 定义全部 8 张表与枚举"
```

### Task 3：首次迁移并生成客户端

**Files:**
- Create: `prisma/migrations/**`（自动生成）

- [ ] **Step 1: 生成并应用迁移到 Neon dev 库**

Run: `pnpm prisma migrate dev --name init`
Expected: 在 `prisma/migrations/` 生成迁移；Neon 库建出 8 张表；自动 `prisma generate`。

- [ ] **Step 2: 验证表已建**

Run: `pnpm prisma db pull --print | head -5`（或 `pnpm prisma studio` 人工看）
Expected: 能读到 `users` 等表结构，无报错。

- [ ] **Step 3: 提交**

```bash
git add prisma/migrations
git commit -m "feat: 初始数据库迁移（8 张表）"
```

### Task 4：DB 测试基建

**Files:**
- Create: `.env.test`（git 忽略，填测试库连接串）
- Modify: `.env.example`（加测试库占位说明）
- Modify: `vitest.config.ts`（加载 .env.test）
- Create: `tests/setup/db.ts`
- Create: `tests/db/smoke.test.ts`

- [ ] **Step 1: 配置测试库环境**

新建 Neon 第二个数据库或分支作为测试库。`.env.test`（git 忽略）：
```
DATABASE_URL=<测试库 pooled 连接串>
DIRECT_URL=<测试库 direct 连接串>
```
`.env.example` 追加说明：
```
# 测试库（.env.test，独立于开发库，会被 truncate）
```
确认 `.gitignore` 的 `.env*` 已覆盖 `.env.test`（已覆盖）。

- [ ] **Step 2: vitest 加载 .env.test**

`vitest.config.ts` 顶部加载（在 `defineConfig` 前）：
```ts
import { config as loadEnv } from 'dotenv';

loadEnv({ path: '.env.test' });
```
并安装 dotenv：`pnpm add -D dotenv`。

- [ ] **Step 3: 对测试库应用迁移**

Run: `pnpm dotenv -e .env.test -- prisma migrate deploy`
（若无 dotenv-cli：`pnpm add -D dotenv-cli` 后再跑）
Expected: 测试库建出全部表。

- [ ] **Step 4: 清表助手**

`tests/setup/db.ts`：
```ts
import { prisma } from '@/lib/db/client';

const TABLES = [
  'stripe_webhook_events',
  'try_on_jobs',
  'images',
  'subscriptions',
  'sessions',
  'oauth_accounts',
  'users',
];

export async function truncateAll(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE;`,
  );
}
```

- [ ] **Step 5: 冒烟测试（证明测试库可用）**

`tests/db/smoke.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '@/lib/db/client';
import { truncateAll } from '../setup/db';

describe('db smoke', () => {
  beforeEach(truncateAll);

  it('creates and reads a user', async () => {
    const u = await prisma.user.create({ data: { email: 'a@example.com' } });
    expect(u.id).toBeTruthy();
    const found = await prisma.user.findUnique({ where: { email: 'a@example.com' } });
    expect(found?.id).toBe(u.id);
  });
});
```

- [ ] **Step 6: 运行**

Run: `pnpm test smoke`
Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add vitest.config.ts tests/setup/db.ts tests/db/smoke.test.ts package.json pnpm-lock.yaml .env.example
git commit -m "test: DB 测试基建（独立测试库 + 清表助手）"
```

---

## Phase B：鉴权纯函数

### Task 5：密码哈希模块（TDD）

**Files:**
- Create: `src/lib/auth/password.ts`
- Test: `tests/auth/password.test.ts`

- [ ] **Step 1: 安装 argon2**

```bash
pnpm add @node-rs/argon2
```
在 `pnpm-workspace.yaml` 的 `allowBuilds` 加 `@node-rs/argon2: true`（若 pnpm 提示拦截 build script），再 `pnpm install`。

- [ ] **Step 2: 写失败测试**

`tests/auth/password.test.ts`：
```ts
import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

describe('password', () => {
  it('verifies a correct password and rejects a wrong one', async () => {
    const hash = await hashPassword('s3cret-pw');
    expect(hash).not.toBe('s3cret-pw');
    expect(await verifyPassword(hash, 's3cret-pw')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});
```

- [ ] **Step 3: 运行确认失败**

Run: `pnpm test password`
Expected: FAIL（模块不存在）。

- [ ] **Step 4: 实现**

`src/lib/auth/password.ts`：
```ts
import { hash, verify } from '@node-rs/argon2';

// OWASP 推荐的 argon2id 参数档位
const OPTS = {
  memoryCost: 19456,
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTS);
}

export function verifyPassword(digest: string, password: string): Promise<boolean> {
  return verify(digest, password, OPTS);
}
```

- [ ] **Step 5: 运行确认通过**

Run: `pnpm test password`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add src/lib/auth/password.ts tests/auth/password.test.ts package.json pnpm-lock.yaml pnpm-workspace.yaml
git commit -m "feat: argon2 密码哈希模块"
```

### Task 6：session token 模块（TDD）

**Files:**
- Create: `src/lib/auth/token.ts`
- Test: `tests/auth/token.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/auth/token.test.ts`：
```ts
import { describe, it, expect } from 'vitest';
import { generateSessionToken, hashToken } from '@/lib/auth/token';

describe('session token', () => {
  it('generates a long random token', () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('hashes deterministically and differently from the raw token', () => {
    const t = generateSessionToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test token`
Expected: FAIL。

- [ ] **Step 3: 实现**

`src/lib/auth/token.ts`：
```ts
import { randomBytes, createHash } from 'node:crypto';

/** 生成不透明随机 session token（放进 cookie 的原值）。 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/** 对 token 取 SHA-256（DB 里只存哈希，泄库也无法还原 cookie 值）。 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test token`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/auth/token.ts tests/auth/token.test.ts
git commit -m "feat: session token 生成与哈希"
```

---

## Phase C：仓储与会话生命周期

### Task 7：session 仓储（TDD，连库）

**Files:**
- Create: `src/lib/db/sessions.ts`
- Test: `tests/db/sessions.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/db/sessions.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '@/lib/db/client';
import { truncateAll } from '../setup/db';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession, validateSessionToken, invalidateSession } from '@/lib/db/sessions';

async function makeUser() {
  return prisma.user.create({ data: { email: `u${Date.now()}@e.com` } });
}

describe('session repository', () => {
  beforeEach(truncateAll);

  it('creates then validates a session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id);
    const result = await validateSessionToken(token);
    expect(result?.user.id).toBe(user.id);
  });

  it('returns null for an unknown token', async () => {
    expect(await validateSessionToken(generateSessionToken())).toBeNull();
  });

  it('invalidates a session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id);
    await invalidateSession(token);
    expect(await validateSessionToken(token)).toBeNull();
  });

  it('rejects an expired session', async () => {
    const user = await makeUser();
    const token = generateSessionToken();
    await createSession(token, user.id, new Date(Date.now() - 1000));
    expect(await validateSessionToken(token)).toBeNull();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test sessions`
Expected: FAIL。

- [ ] **Step 3: 实现**

`src/lib/db/sessions.ts`：
```ts
import type { User } from '@prisma/client';
import { prisma } from './client';
import { hashToken } from '@/lib/auth/token';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * DAY_MS;

export async function createSession(
  token: string,
  userId: string,
  expiresAt = new Date(Date.now() + SESSION_TTL_MS),
): Promise<void> {
  await prisma.session.create({
    data: { sessionToken: hashToken(token), userId, expiresAt },
  });
}

export async function validateSessionToken(
  token: string,
): Promise<{ user: User } | null> {
  const session = await prisma.session.findUnique({
    where: { sessionToken: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (session.user.deletedAt) return null;
  return { user: session.user };
}

export async function invalidateSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { sessionToken: hashToken(token) } });
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test sessions`
Expected: PASS（4 个）。

- [ ] **Step 5: 提交**

```bash
git add src/lib/db/sessions.ts tests/db/sessions.test.ts
git commit -m "feat: session 仓储（创建/校验/失效/过期）"
```

### Task 8：用户 / OAuth 账号仓储（TDD，连库）

**Files:**
- Create: `src/lib/db/users.ts`
- Test: `tests/db/users.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/db/users.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import {
  createUserWithPassword, findUserByEmail, findUserByOAuth, upsertOAuthUser,
} from '@/lib/db/users';

describe('user repository', () => {
  beforeEach(truncateAll);

  it('creates a password user and finds by email', async () => {
    const u = await createUserWithPassword('p@e.com', 'hash123');
    expect(u.email).toBe('p@e.com');
    const found = await findUserByEmail('p@e.com');
    expect(found?.id).toBe(u.id);
  });

  it('upserts an oauth user and finds by provider id', async () => {
    const u = await upsertOAuthUser({
      provider: 'google', providerAccountId: 'g-1', email: 'o@e.com', displayName: 'O',
    });
    const found = await findUserByOAuth('google', 'g-1');
    expect(found?.id).toBe(u.id);
  });

  it('reuses the same user when the same oauth account logs in again', async () => {
    const a = await upsertOAuthUser({ provider: 'google', providerAccountId: 'g-2', email: 'x@e.com' });
    const b = await upsertOAuthUser({ provider: 'google', providerAccountId: 'g-2', email: 'x@e.com' });
    expect(b.id).toBe(a.id);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test users`
Expected: FAIL。

- [ ] **Step 3: 实现**

`src/lib/db/users.ts`：
```ts
import type { User } from '@prisma/client';
import { prisma } from './client';

export function createUserWithPassword(email: string, passwordHash: string): Promise<User> {
  return prisma.user.create({ data: { email, passwordHash } });
}

export function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findFirst({ where: { email, deletedAt: null } });
}

export async function findUserByOAuth(
  provider: string,
  providerAccountId: string,
): Promise<User | null> {
  const acct = await prisma.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId } },
    include: { user: true },
  });
  if (!acct || acct.user.deletedAt) return null;
  return acct.user;
}

interface UpsertOAuthInput {
  provider: string;
  providerAccountId: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
}

export async function upsertOAuthUser(input: UpsertOAuthInput): Promise<User> {
  const existing = await findUserByOAuth(input.provider, input.providerAccountId);
  if (existing) return existing;

  return prisma.user.upsert({
    where: { email: input.email },
    update: {
      oauthAccounts: {
        create: { provider: input.provider, providerAccountId: input.providerAccountId },
      },
    },
    create: {
      email: input.email,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      emailVerifiedAt: new Date(),
      oauthAccounts: {
        create: { provider: input.provider, providerAccountId: input.providerAccountId },
      },
    },
  });
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test users`
Expected: PASS（3 个）。

- [ ] **Step 5: 提交**

```bash
git add src/lib/db/users.ts tests/db/users.test.ts
git commit -m "feat: 用户与 OAuth 账号仓储"
```

---

## Phase D：Cookie 与当前用户

### Task 9：cookie 助手与当前用户

**Files:**
- Create: `src/lib/auth/cookies.ts`
- Create: `src/lib/auth/current-user.ts`

- [ ] **Step 1: cookie 助手**

`src/lib/auth/cookies.ts`：
```ts
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'session';
const DAY = 24 * 60 * 60;

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * DAY,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function readSessionCookie(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}
```

- [ ] **Step 2: 当前用户助手**

`src/lib/auth/current-user.ts`：
```ts
import type { User } from '@prisma/client';
import { readSessionCookie } from './cookies';
import { validateSessionToken } from '@/lib/db/sessions';

export async function getCurrentUser(): Promise<User | null> {
  const token = await readSessionCookie();
  if (!token) return null;
  const result = await validateSessionToken(token);
  return result?.user ?? null;
}
```

- [ ] **Step 3: 类型检查**

Run: `pnpm build`
Expected: 编译通过（这些是服务端模块，仅类型校验）。

- [ ] **Step 4: 提交**

```bash
git add src/lib/auth/cookies.ts src/lib/auth/current-user.ts
git commit -m "feat: session cookie 助手与当前用户读取"
```

---

## Phase E：邮箱密码接口

### Task 10：注册接口（TDD）

**Files:**
- Create: `src/lib/auth/validation.ts`
- Create: `src/app/api/auth/signup/route.ts`
- Test: `tests/auth/signup.test.ts`

- [ ] **Step 1: 输入校验工具**

`src/lib/auth/validation.ts`：
```ts
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && EMAIL_RE.test(email);
}

export function isValidPassword(pw: unknown): pw is string {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 200;
}
```

- [ ] **Step 2: 写失败测试**

`tests/auth/signup.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { POST } from '@/app/api/auth/signup/route';
import { findUserByEmail } from '@/lib/db/users';

function req(body: unknown): Request {
  return new Request('http://localhost/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/signup', () => {
  beforeEach(truncateAll);

  it('400 on invalid email', async () => {
    const res = await POST(req({ email: 'bad', password: 'longenough1' }));
    expect(res.status).toBe(400);
  });

  it('creates a user and sets a session cookie', async () => {
    const res = await POST(req({ email: 'new@e.com', password: 'longenough1' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/session=/);
    const u = await findUserByEmail('new@e.com');
    expect(u?.passwordHash).toBeTruthy();
  });

  it('409 on duplicate email', async () => {
    await POST(req({ email: 'dup@e.com', password: 'longenough1' }));
    const res = await POST(req({ email: 'dup@e.com', password: 'longenough1' }));
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 3: 运行确认失败**

Run: `pnpm test signup`
Expected: FAIL。

- [ ] **Step 4: 实现**

`src/app/api/auth/signup/route.ts`：
```ts
import { NextResponse } from 'next/server';
import { isValidEmail, isValidPassword } from '@/lib/auth/validation';
import { hashPassword } from '@/lib/auth/password';
import { createUserWithPassword, findUserByEmail } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || !isValidEmail(body.email) || !isValidPassword(body.password)) {
    return NextResponse.json({ error: '邮箱或密码格式不正确（密码至少 8 位）' }, { status: 400 });
  }

  const email = (body.email as string).toLowerCase();
  if (await findUserByEmail(email)) {
    return NextResponse.json({ error: '该邮箱已注册' }, { status: 409 });
  }

  const user = await createUserWithPassword(email, await hashPassword(body.password));
  const token = generateSessionToken();
  await createSession(token, user.id);
  await setSessionCookie(token);
  return NextResponse.json({ id: user.id, email: user.email });
}
```

- [ ] **Step 5: 运行确认通过**

Run: `pnpm test signup`
Expected: PASS（3 个）。

- [ ] **Step 6: 提交**

```bash
git add src/lib/auth/validation.ts src/app/api/auth/signup/route.ts tests/auth/signup.test.ts
git commit -m "feat: 邮箱密码注册接口"
```

### Task 11：登录接口（TDD）

**Files:**
- Create: `src/app/api/auth/login/route.ts`
- Test: `tests/auth/login.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/auth/login.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { createUserWithPassword } from '@/lib/db/users';
import { hashPassword } from '@/lib/auth/password';
import { POST } from '@/app/api/auth/login/route';

function req(body: unknown): Request {
  return new Request('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/login', () => {
  beforeEach(truncateAll);

  it('logs in with correct credentials and sets a cookie', async () => {
    await createUserWithPassword('l@e.com', await hashPassword('longenough1'));
    const res = await POST(req({ email: 'l@e.com', password: 'longenough1' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/session=/);
  });

  it('401 on wrong password', async () => {
    await createUserWithPassword('l2@e.com', await hashPassword('longenough1'));
    const res = await POST(req({ email: 'l2@e.com', password: 'wrongpass1' }));
    expect(res.status).toBe(401);
  });

  it('401 on unknown email (no user enumeration)', async () => {
    const res = await POST(req({ email: 'nope@e.com', password: 'longenough1' }));
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test login`
Expected: FAIL。

- [ ] **Step 3: 实现**

`src/app/api/auth/login/route.ts`：
```ts
import { NextResponse } from 'next/server';
import { isValidEmail } from '@/lib/auth/validation';
import { verifyPassword } from '@/lib/auth/password';
import { findUserByEmail } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (!body || !isValidEmail(body.email) || typeof body.password !== 'string') {
    return NextResponse.json({ error: '邮箱或密码不正确' }, { status: 401 });
  }

  const user = await findUserByEmail((body.email as string).toLowerCase());
  // 无论用户是否存在都返回同样的 401，避免用户枚举
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, body.password))) {
    return NextResponse.json({ error: '邮箱或密码不正确' }, { status: 401 });
  }

  const token = generateSessionToken();
  await createSession(token, user.id);
  await setSessionCookie(token);
  return NextResponse.json({ id: user.id, email: user.email });
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test login`
Expected: PASS（3 个）。

- [ ] **Step 5: 提交**

```bash
git add src/app/api/auth/login/route.ts tests/auth/login.test.ts
git commit -m "feat: 邮箱密码登录接口"
```

### Task 12：登出接口（TDD）

**Files:**
- Create: `src/app/api/auth/logout/route.ts`
- Test: `tests/auth/logout.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/auth/logout.test.ts`：
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { truncateAll } from '../setup/db';
import { prisma } from '@/lib/db/client';
import { createUserWithPassword } from '@/lib/db/users';
import { generateSessionToken, hashToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { POST } from '@/app/api/auth/logout/route';

describe('POST /api/auth/logout', () => {
  beforeEach(truncateAll);

  it('deletes the session and clears the cookie', async () => {
    const user = await createUserWithPassword('o@e.com', 'h');
    const token = generateSessionToken();
    await createSession(token, user.id);

    const req = new Request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: { cookie: `session=${token}` },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const left = await prisma.session.findUnique({ where: { sessionToken: hashToken(token) } });
    expect(left).toBeNull();
  });
});
```

> 注：路由用 `next/headers` 的 `cookies()` 读 cookie，测试通过请求头 `cookie` 传入；如运行环境下 `cookies()` 不读取请求头，改为在路由内 `req.headers.get('cookie')` 解析 `session=`。实现步骤已采用后者以保证可测。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test logout`
Expected: FAIL。

- [ ] **Step 3: 实现**

`src/app/api/auth/logout/route.ts`：
```ts
import { NextResponse } from 'next/server';
import { invalidateSession } from '@/lib/db/sessions';
import { SESSION_COOKIE, clearSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

export async function POST(req: Request): Promise<Response> {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await invalidateSession(token);
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test logout`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/api/auth/logout/route.ts tests/auth/logout.test.ts
git commit -m "feat: 登出接口"
```

---

## Phase F：Google OAuth

### Task 13：Arctic Google 客户端

**Files:**
- Create: `src/lib/auth/google.ts`
- Modify: `.env.example`、`.env.local`

- [ ] **Step 1: 安装 arctic**

```bash
pnpm add arctic
```

- [ ] **Step 2: 环境变量**

`.env.example` 追加：
```
# Google OAuth（Google Cloud Console 创建 OAuth 凭据）
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3100/api/auth/google/callback
```
`.env.local` 填真实值，并在 Google Console 把上面的 redirect URI 加入白名单。

- [ ] **Step 3: 客户端**

`src/lib/auth/google.ts`：
```ts
import { Google } from 'arctic';

export function googleClient(): Google {
  return new Google(
    process.env.GOOGLE_CLIENT_ID ?? '',
    process.env.GOOGLE_CLIENT_SECRET ?? '',
    process.env.GOOGLE_REDIRECT_URI ?? '',
  );
}

export const GOOGLE_SCOPES = ['openid', 'profile', 'email'];
```

- [ ] **Step 4: 提交**

```bash
git add src/lib/auth/google.ts .env.example package.json pnpm-lock.yaml
git commit -m "feat: Arctic Google OAuth 客户端配置"
```

### Task 14：OAuth 起点路由

**Files:**
- Create: `src/app/api/auth/google/route.ts`

- [ ] **Step 1: 实现（生成 state+PKCE，写临时 cookie，重定向）**

`src/app/api/auth/google/route.ts`：
```ts
import { generateState, generateCodeVerifier } from 'arctic';
import { cookies } from 'next/headers';
import { googleClient, GOOGLE_SCOPES } from '@/lib/auth/google';

export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const url = googleClient().createAuthorizationURL(state, codeVerifier, GOOGLE_SCOPES);

  const store = await cookies();
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600, sameSite: 'lax' as const };
  store.set('google_oauth_state', state, opts);
  store.set('google_code_verifier', codeVerifier, opts);

  return Response.redirect(url.toString());
}
```

- [ ] **Step 2: 类型/构建检查**

Run: `pnpm build`
Expected: 编译通过。

- [ ] **Step 3: 提交**

```bash
git add src/app/api/auth/google/route.ts
git commit -m "feat: Google OAuth 起点路由"
```

### Task 15：OAuth 回调路由

**Files:**
- Create: `src/app/api/auth/google/callback/route.ts`

- [ ] **Step 1: 实现（校验 state、换 token、取用户信息、upsert、建会话）**

`src/app/api/auth/google/callback/route.ts`：
```ts
import { cookies } from 'next/headers';
import { decodeIdToken } from 'arctic';
import { googleClient } from '@/lib/auth/google';
import { upsertOAuthUser } from '@/lib/db/users';
import { generateSessionToken } from '@/lib/auth/token';
import { createSession } from '@/lib/db/sessions';
import { setSessionCookie } from '@/lib/auth/cookies';

export const runtime = 'nodejs';

interface GoogleClaims {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  const store = await cookies();
  const storedState = store.get('google_oauth_state')?.value;
  const codeVerifier = store.get('google_code_verifier')?.value;

  if (!code || !state || !storedState || state !== storedState || !codeVerifier) {
    return new Response('OAuth state 校验失败', { status: 400 });
  }

  let claims: GoogleClaims;
  try {
    const tokens = await googleClient().validateAuthorizationCode(code, codeVerifier);
    claims = decodeIdToken(tokens.idToken()) as GoogleClaims;
  } catch {
    return new Response('OAuth 换码失败', { status: 400 });
  }

  const user = await upsertOAuthUser({
    provider: 'google',
    providerAccountId: claims.sub,
    email: claims.email.toLowerCase(),
    displayName: claims.name,
    avatarUrl: claims.picture,
  });

  const token = generateSessionToken();
  await createSession(token, user.id);
  await setSessionCookie(token);

  store.delete('google_oauth_state');
  store.delete('google_code_verifier');
  return Response.redirect(new URL('/', req.url).toString());
}
```

- [ ] **Step 2: 构建检查**

Run: `pnpm build`
Expected: 编译通过。

- [ ] **Step 3: 提交**

```bash
git add src/app/api/auth/google/callback/route.ts
git commit -m "feat: Google OAuth 回调路由"
```

---

## Phase G：最小 UI 与验收

### Task 16：登录/注册页与首页登录态

**Files:**
- Create: `src/app/(auth)/login/page.tsx`
- Create: `src/app/(auth)/signup/page.tsx`
- Modify: `src/app/page.tsx`（顶部显示登录态）

- [ ] **Step 1: 注册页**

`src/app/(auth)/signup/page.tsx`：
```tsx
'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) router.push('/');
    else setError((await res.json()).error ?? '注册失败');
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-bold">注册</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input className="rounded border px-3 py-2" type="email" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="rounded border px-3 py-2" type="password" placeholder="密码（至少 8 位）" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <span className="text-sm text-red-500">{error}</span>}
        <Button type="submit">注册</Button>
      </form>
      <a className="text-sm text-neutral-500" href="/login">已有账号？登录</a>
      <a className="text-sm text-neutral-500" href="/api/auth/google">用 Google 登录</a>
    </main>
  );
}
```

- [ ] **Step 2: 登录页**

`src/app/(auth)/login/page.tsx`：
```tsx
'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) router.push('/');
    else setError((await res.json()).error ?? '登录失败');
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-bold">登录</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input className="rounded border px-3 py-2" type="email" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="rounded border px-3 py-2" type="password" placeholder="密码" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <span className="text-sm text-red-500">{error}</span>}
        <Button type="submit">登录</Button>
      </form>
      <a className="text-sm text-neutral-500" href="/signup">没有账号？注册</a>
      <a className="text-sm text-neutral-500" href="/api/auth/google">用 Google 登录</a>
    </main>
  );
}
```

- [ ] **Step 3: 首页显示登录态**

在 `src/app/page.tsx` 顶部（`Studio` 组件之外）加一个服务端包装显示当前用户。由于现有 `page.tsx` 是 `'use client'`，改为：保留客户端 `Studio`，新增一个服务端读取并通过 header 区显示。最简做法——在 `src/app/page.tsx` 顶部保持不变，另在 header 文案下方加一行登录入口链接（不引入服务端读取，避免改动客户端边界）：

在 `Studio` 的 `<header>` 内 `<p>` 之后插入：
```tsx
<p className="mt-1 text-xs text-neutral-400">
  <a href="/login" className="underline">登录</a> 后可保存试穿历史
</p>
```

> 说明：完整"显示已登录邮箱/登出按钮"涉及把首页拆成服务端外壳 + 客户端内容，留到历史记录计划再做；本计划仅放置登录入口，保证鉴权流程可达。

- [ ] **Step 4: 全量测试 + 构建**

Run: `pnpm test`
Expected: 全部 PASS。
Run: `pnpm build`
Expected: 构建通过。

- [ ] **Step 5: 提交**

```bash
git add "src/app/(auth)/login/page.tsx" "src/app/(auth)/signup/page.tsx" src/app/page.tsx
git commit -m "feat: 登录/注册页与首页登录入口"
```

### Task 17：手动验收

**Files:** 无

- [ ] **Step 1: 起服务（备用端口，先确认 3100 是否被占）**

Run: `pnpm dev --port 3100`（若占用换 3102）

- [ ] **Step 2: 走查清单**

- 访问 `/signup` 注册 → 跳回首页，浏览器有 httpOnly `session` cookie
- 登出接口 `POST /api/auth/logout` 后 cookie 失效
- `/login` 用刚注册账号登录成功；错误密码提示"邮箱或密码不正确"
- 重复邮箱注册返回 409
- 点"用 Google 登录" → 完成 Google 授权 → 跳回首页（需先在 Google Console 配好凭据与 redirect URI）
- Neon 控制台可见 `users` / `sessions` / `oauth_accounts` 有数据

- [ ] **Step 3: 停服务**

`Ctrl+C`。

---

## Self-Review 结论

- **Spec 覆盖**：8 张表全部建模（Task 2）；账号身份+OAuth+session 表落地并有业务（Phase B–F）；`images`/`try_on_jobs`/`subscriptions`/`stripe_webhook_events` 建表但不实现业务（符合本计划范围声明，留待后续计划）。鉴权决策（自建、argon2、session 表、Arctic OAuth）逐条实现。
- **占位符**：无 TBD/TODO；每个代码步骤含完整代码与命令。
- **类型一致**：`generateSessionToken`/`hashToken`、`createSession(token,userId,expiresAt?)`、`validateSessionToken`→`{user}`、`createUserWithPassword`/`findUserByEmail`/`findUserByOAuth`/`upsertOAuthUser`、`setSessionCookie`/`clearSessionCookie`/`readSessionCookie`/`SESSION_COOKIE` 全程一致。
- **已知取舍**：首页完整登录态/登出按钮留到历史记录计划；邮箱验证邮件未发（`emailVerifiedAt` 字段已留，OAuth 用户直接置信）；测试连真实 Neon 测试库，需联网。
```
