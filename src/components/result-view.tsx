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
