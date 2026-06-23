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
        <p className="mt-1 text-xs text-neutral-400">
          <a href="/login" className="underline">登录</a> 后可保存试穿历史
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
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 生成中（约 10–20 秒）
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" /> 生成试穿预览
              </>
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
