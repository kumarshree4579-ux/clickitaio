'use client';
import { useRef, useCallback, useEffect } from 'react';
import { apiFetch } from './apiFetch';

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export function useAbortableFetch() {
  const controllerRef = useRef<AbortController | null>(null);

  const abortableFetch = useCallback(async (endpoint: string, options: RequestInit = {}) => {
    if (controllerRef.current) {
      controllerRef.current.abort();
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      return await apiFetch(endpoint, {
        ...options,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      if (isAbortError(err)) {
        return null;
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
    };
  }, []);

  return abortableFetch;
}

export function useAbortableRequests() {
  const controllersRef = useRef<Map<string, AbortController>>(new Map());

  const fetchWithKey = useCallback(async (key: string, endpoint: string, options: RequestInit = {}) => {
    const existing = controllersRef.current.get(key);
    if (existing) existing.abort();

    const controller = new AbortController();
    controllersRef.current.set(key, controller);

    try {
      return await apiFetch(endpoint, { ...options, signal: controller.signal });
    } catch (err: unknown) {
      if (isAbortError(err)) return null;
      throw err;
    }
  }, []);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      controllers.forEach(c => c.abort());
      controllers.clear();
    };
  }, []);

  return fetchWithKey;
}
