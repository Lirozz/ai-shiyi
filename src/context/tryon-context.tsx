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
      setGarmentState((g) => {
        recompute(next, g);
        return g;
      });
      return next;
    });
    setError(null);
  }, [recompute]);

  const setGarment = useCallback((file: File | null) => {
    setGarmentState((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      const next = file ? toInput(file) : null;
      setPersonState((p) => {
        recompute(p, next);
        return p;
      });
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
    person,
    garment,
    status,
    result,
    error,
    setPerson,
    setGarment,
    generate,
    changeGarment,
    reset,
  }), [person, garment, status, result, error, setPerson, setGarment, generate, changeGarment, reset]);

  return <TryOnContext.Provider value={value}>{children}</TryOnContext.Provider>;
}

export function useTryOn(): TryOnContextValue {
  const ctx = useContext(TryOnContext);
  if (!ctx) throw new Error('useTryOn must be used within TryOnProvider');
  return ctx;
}
