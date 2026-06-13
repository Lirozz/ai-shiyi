'use client';

import React, { useRef, useState } from 'react';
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
    if (err) {
      setError(err.message);
      return;
    }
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
              onClick={(e) => {
                e.stopPropagation();
                setError(null);
                onClear();
              }}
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
