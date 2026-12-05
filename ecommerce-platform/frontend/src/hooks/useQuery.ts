import { useCallback, useEffect, useRef, useState } from 'react';
import { get, errMsg } from '@/services/api';

/** Minimal fetch hook with loading / error / refetch and stale-response protection. */
export function useFetch<T>(url: string | null, params?: object, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [loading, setLoading] = useState(!!url); const [error, setError] = useState<string | null>(null);
  const seq = useRef(0); const key = JSON.stringify(params ?? {});
  const run = useCallback(async () => {
    if (!url) { setLoading(false); return; }
    const id = ++seq.current; setLoading(true); setError(null);
    try { const d = await get<T>(url, params); if (id === seq.current) setData(d); } catch (e) { if (id === seq.current) setError(errMsg(e)); } finally { if (id === seq.current) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key, ...deps]);
  useEffect(() => { run(); }, [run]);
  return { data, loading, error, refetch: run, setData };
}
export function useDebounced<T>(value: T, ms = 350) { const [v, setV] = useState(value); useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]); return v; }
