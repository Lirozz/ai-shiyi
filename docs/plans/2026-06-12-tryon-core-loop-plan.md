# 虚拟试衣核心闭环（里程碑 1）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让游客上传人物照 + 服装图，在单页 Web 应用中生成一张静态试穿预览图，并可在会话内连续换装。

**Architecture:** 单体 Next.js（App Router）。前端用 React Context 状态机驱动上传/生成/结果/错误流转；服务端 `POST /api/tryon` 校验输入后调用可插拔 `TryOnProvider`。本期 Provider 为 MockTryOnProvider（合成占位图），真实模型后续新增 Provider 文件即可接入，页面与 API 零改动。服务端不持久化任何图片。

**Tech Stack:** Next.js（最新）、TypeScript 5、Tailwind CSS 4、shadcn/ui、Lucide React、sharp（Mock 合成图）、Vitest（测试）、pnpm。

上游设计文档：[../specs/2026-06-12-tryon-core-loop-design.md](../specs/2026-06-12-tryon-core-loop-design.md)

---

## 文件结构

| 文件 | 职责 |
|------|------|
| `src/lib/tryon/types.ts` | `GarmentCategory`、`TryOnResult`、`TryOnProvider` 接口 |
| `src/lib/tryon/validation.ts` | 图片输入校验（MIME 白名单、≤10MB），返回中文错误，前后端共用 |
| `src/lib/tryon/mock-provider.ts` | `MockTryOnProvider`：人物图为底 + 服装角标 + 水印，延迟可配 |
| `src/lib/tryon/timeout.ts` | `withTimeout` + `TimeoutError` |
| `src/lib/tryon/index.ts` | `getProvider()`：按 `TRYON_PROVIDER` 选实现 |
| `src/app/api/tryon/route.ts` | `POST /api/tryon`，校验 → 生成 → 返回 data URL |
| `src/context/tryon-context.tsx` | 前端状态机（idle/ready/generating/result/error） |
| `src/components/upload-box.tsx` | 单个上传框：本地校验 + 预览 |
| `src/components/result-view.tsx` | 结果图 + 下载/重新生成/换一件 |
| `src/app/page.tsx` | 单页组装 |
| `tests/lib/validation.test.ts` | 校验单测 |
| `tests/lib/mock-provider.test.ts` | Mock 生成单测 |
| `tests/api/tryon-route.test.ts` | API 集成测试 |

---

## Task 0: 脚手架与依赖

**Files:**
- Create: 整个 Next.js 项目骨架于 `C:\Users\hz\my-invest-agent\ai-shiyi`（已有 `.git` 与 `docs/`）

- [ ] **Step 1: 在已存在的 ai-shiyi 目录内初始化 Next.js**

Run（在 `C:\Users\hz\my-invest-agent\ai-shiyi`）：
```bash
pnpm create next-app@latest . --ts --tailwind --app --src-dir --import-alias "@/*" --eslint --use-pnpm --no-turbopack --no-git
```
Expected: 生成 `package.json`、`src/app/`、`tailwind` 配置等；不重新初始化 git（`--no-git`），不覆盖 `docs/`。

- [ ] **Step 2: 安装运行时与测试依赖**

```bash
pnpm add sharp
pnpm add -D vitest @types/node
pnpm dlx shadcn@latest init -d
pnpm dlx shadcn@latest add button card
```
Expected: `sharp`、`vitest` 入 `package.json`；shadcn 生成 `components.json`、`src/components/ui/button.tsx`、`src/components/ui/card.tsx`、`src/lib/utils.ts`。

- [ ] **Step 3: 配置 Vitest**

Create `vitest.config.ts`：
```ts
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
```

Modify `package.json` scripts，加入：
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: 提交脚手架**

```bash
git add -A
git commit -m "chore: 初始化 Next.js 脚手架 + shadcn/ui + vitest"
```

---

## Task 1: Provider 类型与超时工具

**Files:**
- Create: `src/lib/tryon/types.ts`
- Create: `src/lib/tryon/timeout.ts`

- [ ] **Step 1: 写类型**

`src/lib/tryon/types.ts`：
```ts
export type GarmentCategory = 'top' | 'bottom' | 'dress';

export interface TryOnResult {
  image: Buffer;
  category: GarmentCategory;
}

export interface TryOnProvider {
  generate(person: Buffer, garment: Buffer): Promise<TryOnResult>;
}
```

- [ ] **Step 2: 写超时工具**

`src/lib/tryon/timeout.ts`：
```ts
export class TimeoutError extends Error {
  constructor(message = 'operation timed out') {
    super(message);
    this.name = 'TimeoutError';
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError()), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}
```

- [ ] **Step 3: 提交**

```bash
git add src/lib/tryon/types.ts src/lib/tryon/timeout.ts
git commit -m "feat: TryOnProvider 类型与 withTimeout 工具"
```

---

## Task 2: 输入校验（TDD）

**Files:**
- Create: `src/lib/tryon/validation.ts`
- Test: `tests/lib/validation.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/lib/validation.test.ts`：
```ts
import { describe, it, expect } from 'vitest';
import { validateImage } from '@/lib/tryon/validation';

function fakeFile(type: string, size: number): File {
  const blob = new Blob([new Uint8Array(size)], { type });
  return new File([blob], 'x', { type });
}

describe('validateImage', () => {
  it('rejects missing file', () => {
    expect(validateImage(null, '人物照片')?.code).toBe('missing');
  });
  it('rejects wrong type', () => {
    expect(validateImage(fakeFile('application/pdf', 10), '人物照片')?.code).toBe('type');
  });
  it('rejects oversize file', () => {
    expect(validateImage(fakeFile('image/png', 11 * 1024 * 1024), '人物照片')?.code).toBe('size');
  });
  it('accepts valid png', () => {
    expect(validateImage(fakeFile('image/png', 1024), '人物照片')).toBeNull();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test`
Expected: FAIL，`validateImage` 未定义。

- [ ] **Step 3: 实现校验**

`src/lib/tryon/validation.ts`：
```ts
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BYTES = 10 * 1024 * 1024;

export interface ValidationError {
  code: 'missing' | 'type' | 'size';
  message: string;
}

export function validateImage(file: File | null, label: string): ValidationError | null {
  if (!file) return { code: 'missing', message: `请上传${label}` };
  if (!ALLOWED_TYPES.includes(file.type)) {
    return { code: 'type', message: `${label}格式不支持，请上传 JPG / PNG / WebP` };
  }
  if (file.size > MAX_BYTES) {
    return { code: 'size', message: `${label}超过 10MB，请换一张` };
  }
  return null;
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/tryon/validation.ts tests/lib/validation.test.ts
git commit -m "feat: 图片输入校验"
```

---

## Task 3: MockTryOnProvider（TDD）

**Files:**
- Create: `src/lib/tryon/mock-provider.ts`
- Test: `tests/lib/mock-provider.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/lib/mock-provider.test.ts`：
```ts
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { MockTryOnProvider } from '@/lib/tryon/mock-provider';

async function solid(color: string): Promise<Buffer> {
  return sharp({
    create: { width: 200, height: 200, channels: 3, background: color },
  }).png().toBuffer();
}

describe('MockTryOnProvider', () => {
  it('returns a 768x1024 png and a category', async () => {
    const provider = new MockTryOnProvider(0);
    const result = await provider.generate(await solid('red'), await solid('blue'));
    expect(result.category).toBe('top');
    const meta = await sharp(result.image).metadata();
    expect(meta.width).toBe(768);
    expect(meta.height).toBe(1024);
    expect(meta.format).toBe('png');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test mock-provider`
Expected: FAIL，`MockTryOnProvider` 未定义。

- [ ] **Step 3: 实现 Mock**

`src/lib/tryon/mock-provider.ts`：
```ts
import sharp from 'sharp';
import type { TryOnProvider, TryOnResult } from './types';

const WIDTH = 768;
const HEIGHT = 1024;

export class MockTryOnProvider implements TryOnProvider {
  constructor(private readonly delayMs = 2000) {}

  async generate(person: Buffer, garment: Buffer): Promise<TryOnResult> {
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs));
    }

    const base = await sharp(person).resize(WIDTH, HEIGHT, { fit: 'cover' }).toBuffer();
    const thumb = await sharp(garment).resize(180, 180, { fit: 'cover' }).toBuffer();

    const watermark = Buffer.from(
      `<svg width="${WIDTH}" height="${HEIGHT}">
        <rect x="0" y="${HEIGHT - 70}" width="${WIDTH}" height="70" fill="black" fill-opacity="0.45"/>
        <text x="50%" y="${HEIGHT - 28}" font-family="sans-serif" font-size="34"
              fill="white" text-anchor="middle" letter-spacing="2">TRY-ON PREVIEW</text>
      </svg>`,
    );

    const image = await sharp(base)
      .composite([
        { input: thumb, top: 20, left: WIDTH - 200 },
        { input: watermark, top: 0, left: 0 },
      ])
      .png()
      .toBuffer();

    return { image, category: 'top' };
  }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm test mock-provider`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/tryon/mock-provider.ts tests/lib/mock-provider.test.ts
git commit -m "feat: MockTryOnProvider 合成占位预览图"
```

---

## Task 4: Provider 注册表

**Files:**
- Create: `src/lib/tryon/index.ts`

- [ ] **Step 1: 实现注册表**

`src/lib/tryon/index.ts`：
```ts
import type { TryOnProvider } from './types';
import { MockTryOnProvider } from './mock-provider';

let cached: TryOnProvider | null = null;

export function getProvider(): TryOnProvider {
  if (cached) return cached;
  const name = process.env.TRYON_PROVIDER ?? 'mock';
  switch (name) {
    case 'mock':
      cached = new MockTryOnProvider();
      break;
    default:
      throw new Error(`Unknown TRYON_PROVIDER: ${name}`);
  }
  return cached;
}

export type { TryOnProvider } from './types';
```

- [ ] **Step 2: 提交**

```bash
git add src/lib/tryon/index.ts
git commit -m "feat: TryOnProvider 注册表（按 env 选实现）"
```

---

## Task 5: API 路由（TDD）

**Files:**
- Create: `src/app/api/tryon/route.ts`
- Test: `tests/api/tryon-route.test.ts`

- [ ] **Step 1: 写失败测试**

`tests/api/tryon-route.test.ts`：
```ts
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { POST } from '@/app/api/tryon/route';

async function solid(color: string): Promise<File> {
  const buf = await sharp({
    create: { width: 100, height: 100, channels: 3, background: color },
  }).png().toBuffer();
  return new File([buf], 'img.png', { type: 'image/png' });
}

function reqWith(form: FormData): Request {
  return new Request('http://localhost/api/tryon', { method: 'POST', body: form });
}

describe('POST /api/tryon', () => {
  it('400 when person image missing', async () => {
    const form = new FormData();
    form.set('garmentImage', await solid('blue'));
    const res = await POST(reqWith(form));
    expect(res.status).toBe(400);
  });

  it('200 with result data url and category for valid input', async () => {
    const form = new FormData();
    form.set('personImage', await solid('red'));
    form.set('garmentImage', await solid('blue'));
    const res = await POST(reqWith(form));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.resultImage).toMatch(/^data:image\/png;base64,/);
    expect(body.category).toBe('top');
  });
});
```

> 注：测试默认走 `TRYON_PROVIDER=mock`，Mock 默认延迟 2s；如测试超时，在 `vitest.config.ts` 设 `test.testTimeout: 15000`，或在测试中通过环境变量降低延迟。本期保持默认，Vitest 单测超时上调到 15s。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm test tryon-route`
Expected: FAIL，`POST` 未定义。

- [ ] **Step 3: 实现路由**

`src/app/api/tryon/route.ts`：
```ts
import { NextResponse } from 'next/server';
import { getProvider } from '@/lib/tryon';
import { validateImage } from '@/lib/tryon/validation';
import { withTimeout, TimeoutError } from '@/lib/tryon/timeout';

export const runtime = 'nodejs';

const GENERATE_TIMEOUT_MS = 60_000;

export async function POST(req: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const personField = form.get('personImage');
  const garmentField = form.get('garmentImage');
  const person = personField instanceof File ? personField : null;
  const garment = garmentField instanceof File ? garmentField : null;

  const personErr = validateImage(person, '人物照片');
  if (personErr) return NextResponse.json({ error: personErr.message }, { status: 400 });
  const garmentErr = validateImage(garment, '服装图片');
  if (garmentErr) return NextResponse.json({ error: garmentErr.message }, { status: 400 });

  const personBuf = Buffer.from(await person!.arrayBuffer());
  const garmentBuf = Buffer.from(await garment!.arrayBuffer());

  try {
    const result = await withTimeout(
      getProvider().generate(personBuf, garmentBuf),
      GENERATE_TIMEOUT_MS,
    );
    const resultImage = `data:image/png;base64,${result.image.toString('base64')}`;
    return NextResponse.json({ resultImage, category: result.category });
  } catch (e) {
    if (e instanceof TimeoutError) {
      return NextResponse.json({ error: '生成超时，请重试' }, { status: 504 });
    }
    return NextResponse.json({ error: '生成失败，请重试' }, { status: 502 });
  }
}
```

- [ ] **Step 4: 上调测试超时并运行确认通过**

在 `vitest.config.ts` 的 `test` 中加 `testTimeout: 15000`。
Run: `pnpm test`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/api/tryon/route.ts tests/api/tryon-route.test.ts vitest.config.ts
git commit -m "feat: POST /api/tryon 路由（校验+生成+超时）"
```

---

## Task 6: 前端状态机 Context

**Files:**
- Create: `src/context/tryon-context.tsx`

- [ ] **Step 1: 实现 Context**

`src/context/tryon-context.tsx`：
```tsx
'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type Status = 'idle' | 'ready' | 'generating' | 'result' | 'error';

export interface ImageInput {
  file: File;
  previewUrl: string;
}

export interface ResultData {
  image: string;
  category: string;
}

interface TryOnContextValue {
  person: ImageInput | null;
  garment: ImageInput | null;
  status: Status;
  result: ResultData | null;
  error: string | null;
  setPerson: (file: File | null) => void;
  setGarment: (file: File | null) => void;
  generate: () => Promise<void>;
  changeGarment: () => void;
  reset: () => void;
}

const TryOnContext = createContext<TryOnContextValue | null>(null);

function toInput(file: File): ImageInput {
  return { file, previewUrl: URL.createObjectURL(file) };
}

export function TryOnProvider({ children }: { children: React.ReactNode }) {
  const [person, setPersonState] = useState<ImageInput | null>(null);
  const [garment, setGarmentState] = useState<ImageInput | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<ResultData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recompute = useCallback((p: ImageInput | null, g: ImageInput | null) => {
    setStatus(p && g ? 'ready' : 'idle');
  }, []);

  const setPerson = useCallback((file: File | null) => {
    setPersonState((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      const next = file ? toInput(file) : null;
      setGarmentState((g) => { recompute(next, g); return g; });
      return next;
    });
    setError(null);
  }, [recompute]);

  const setGarment = useCallback((file: File | null) => {
    setGarmentState((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      const next = file ? toInput(file) : null;
      setPersonState((p) => { recompute(p, next); return p; });
      return next;
    });
    setError(null);
  }, [recompute]);

  const generate = useCallback(async () => {
    if (!person || !garment) return;
    setStatus('generating');
    setError(null);
    try {
      const form = new FormData();
      form.set('personImage', person.file);
      form.set('garmentImage', garment.file);
      const res = await fetch('/api/tryon', { method: 'POST', body: form });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? '生成失败，请重试');
        setStatus('error');
        return;
      }
      setResult({ image: body.resultImage, category: body.category });
      setStatus('result');
    } catch {
      setError('网络异常，请重试');
      setStatus('error');
    }
  }, [person, garment]);

  const changeGarment = useCallback(() => {
    setGarmentState((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setResult(null);
    setError(null);
    setStatus('idle');
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setStatus(person && garment ? 'ready' : 'idle');
  }, [person, garment]);

  const value = useMemo<TryOnContextValue>(() => ({
    person, garment, status, result, error,
    setPerson, setGarment, generate, changeGarment, reset,
  }), [person, garment, status, result, error, setPerson, setGarment, generate, changeGarment, reset]);

  return <TryOnContext.Provider value={value}>{children}</TryOnContext.Provider>;
}

export function useTryOn(): TryOnContextValue {
  const ctx = useContext(TryOnContext);
  if (!ctx) throw new Error('useTryOn must be used within TryOnProvider');
  return ctx;
}
```

- [ ] **Step 2: 提交**

```bash
git add src/context/tryon-context.tsx
git commit -m "feat: 前端试衣状态机 Context"
```

---

## Task 7: UploadBox 组件

**Files:**
- Create: `src/components/upload-box.tsx`

- [ ] **Step 1: 实现组件**

`src/components/upload-box.tsx`：
```tsx
'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import { Upload, X } from 'lucide-react';
import { validateImage } from '@/lib/tryon/validation';
import { Button } from '@/components/ui/button';

interface UploadBoxProps {
  label: string;
  value: { previewUrl: string } | null;
  onSelect: (file: File) => void;
  onClear: () => void;
}

export function UploadBox({ label, value, onSelect, onClear }: UploadBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const err = validateImage(file, label);
    if (err) { setError(err.message); return; }
    setError(null);
    onSelect(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-neutral-700">{label}</span>
      <div
        className="relative flex aspect-[3/4] w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-neutral-300 bg-neutral-50 transition hover:border-neutral-400"
        onClick={() => inputRef.current?.click()}
      >
        {value ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value.previewUrl} alt={label} className="h-full w-full object-cover" />
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-2 top-2 h-8 w-8"
              onClick={(e) => { e.stopPropagation(); setError(null); onClear(); }}
            >
              <X className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 text-neutral-400">
            <Upload className="h-8 w-8" />
            <span className="text-sm">点击上传</span>
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {error && <span className="text-xs text-red-500">{error}</span>}
    </div>
  );
}
```

> 说明：预览用原生 `<img>`（blob: URL，next/image 不便处理），已就地禁用对应 lint 规则。

- [ ] **Step 2: 提交**

```bash
git add src/components/upload-box.tsx
git commit -m "feat: UploadBox 上传组件（本地校验+预览）"
```

---

## Task 8: ResultView 组件

**Files:**
- Create: `src/components/result-view.tsx`

- [ ] **Step 1: 实现组件**

`src/components/result-view.tsx`：
```tsx
'use client';

import React from 'react';
import { Download, RefreshCw, Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTryOn } from '@/context/tryon-context';

const CATEGORY_LABEL: Record<string, string> = {
  top: '上装',
  bottom: '下装',
  dress: '连衣裙',
};

export function ResultView() {
  const { result, generate, changeGarment } = useTryOn();
  if (!result) return null;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={result.image} alt="试穿预览" className="max-h-[70vh] rounded-xl shadow-lg" />
      <span className="text-sm text-neutral-500">
        识别类别：{CATEGORY_LABEL[result.category] ?? result.category}
      </span>
      <div className="flex flex-wrap justify-center gap-3">
        <a href={result.image} download="try-on-preview.png">
          <Button variant="default">
            <Download className="mr-2 h-4 w-4" /> 下载
          </Button>
        </a>
        <Button variant="outline" onClick={() => generate()}>
          <RefreshCw className="mr-2 h-4 w-4" /> 重新生成
        </Button>
        <Button variant="outline" onClick={changeGarment}>
          <Shirt className="mr-2 h-4 w-4" /> 换一件衣服
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 提交**

```bash
git add src/components/result-view.tsx
git commit -m "feat: ResultView 结果展示组件"
```

---

## Task 9: 主页面组装

**Files:**
- Modify: `src/app/page.tsx`（覆盖默认模板）
- Modify: `src/app/layout.tsx`（包裹 Provider，可选）

- [ ] **Step 1: 写主页面**

`src/app/page.tsx`：
```tsx
'use client';

import React from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TryOnProvider, useTryOn } from '@/context/tryon-context';
import { UploadBox } from '@/components/upload-box';
import { ResultView } from '@/components/result-view';

function Studio() {
  const { person, garment, status, error, setPerson, setGarment, generate } = useTryOn();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center gap-8 px-4 py-10">
      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">虚拟试衣</h1>
        <p className="mt-2 text-sm text-neutral-500">
          上传你的照片和一件衣服，生成购买前的试穿预览图
        </p>
      </header>

      {status === 'result' ? (
        <ResultView />
      ) : (
        <>
          <div className="grid w-full grid-cols-2 gap-4">
            <UploadBox
              label="人物照片"
              value={person}
              onSelect={(f) => setPerson(f)}
              onClear={() => setPerson(null)}
            />
            <UploadBox
              label="服装图片"
              value={garment}
              onSelect={(f) => setGarment(f)}
              onClear={() => setGarment(null)}
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <Button
            size="lg"
            disabled={status !== 'ready' && status !== 'error'}
            onClick={() => generate()}
          >
            {status === 'generating' ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> 生成中（约 10–20 秒）</>
            ) : (
              <><Sparkles className="mr-2 h-4 w-4" /> 生成试穿预览</>
            )}
          </Button>
        </>
      )}
    </main>
  );
}

export default function Page() {
  return (
    <TryOnProvider>
      <Studio />
    </TryOnProvider>
  );
}
```

- [ ] **Step 2: 确认全量测试通过**

Run: `pnpm test`
Expected: 全部 PASS。

- [ ] **Step 3: 类型与构建检查**

Run: `pnpm build`
Expected: 构建成功，无类型错误。

- [ ] **Step 4: 提交**

```bash
git add src/app/page.tsx
git commit -m "feat: 试衣主页面组装核心闭环"
```

---

## Task 10: 手动验收

**Files:** 无（运行验证）

- [ ] **Step 1: 备用端口启动**

Run: `pnpm dev --port 3100`（备用端口，避免干扰其他服务）
Expected: 服务启动于 http://localhost:3100。

- [ ] **Step 2: 走查清单**

- 上传人物图 + 服装图 → 「生成试穿预览」可点 → 约 2 秒后出结果图（带角标与水印）
- 结果页「换一件衣服」→ 人物图保留、服装框清空、回到上传态
- 结果页「重新生成」→ 重新出图
- 上传非图片/超大文件 → 即时红字提示，不发请求
- 删除已上传图（X 按钮）→ 预览清空、生成按钮置灰

- [ ] **Step 3: 停止服务**

`Ctrl+C` 结束 dev server。

---

## Self-Review 结论

- **Spec 覆盖**：上传(Task 7) / 自动识别类别(Mock 返回 category，Task 3/8) / 生成预览(Task 3/5) / 会话内换装复用人物图(Task 6 changeGarment) / 低门槛输入(校验仅类型+大小，Task 2) / 错误重试(Task 5/6) / 静态图输出(全) 均有任务。账号、历史、订阅明确属里程碑 2/3，本期不覆盖（设计已声明）。
- **占位符**：无 TBD/TODO；所有代码步骤含完整代码。
- **类型一致**：`TryOnProvider.generate(person, garment)`、`TryOnResult{image,category}`、API 返回 `{resultImage, category}`、Context `ResultData{image,category}` 全程一致。
- **已知取舍**：ESLint 采用 Next 默认而非 Airbnb（避免 Next 16 flat-config 适配阻塞实施），构成对技术约束的一处偏离，已记录，留待后续。
