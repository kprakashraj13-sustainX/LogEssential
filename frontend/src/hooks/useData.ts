import { useCallback, useEffect, useState, useRef } from "react";
import { get, visibility } from "@/services/api";
import { failure } from "@/lib/utils";
import { useAuth } from "./useAuth";
export function useData<T>(path: string | null, live = false) {
  const { privacyShield } = useAuth();
  const key = String(privacyShield) + path;
  const [result, set] = useState<{
    key: string;
    data?: T;
    error?: string;
    pending?: boolean;
    updated?: string;
  }>({ key: "" });
  const [rev, tick] = useState(0);
  const refresh = useCallback(() => tick((n) => n + 1), []);
  const pollRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    let working = false;
    async function load() {
      if (working || !path || ctrl.signal.aborted) return;
      working = true;
      set((prev) => ({
        ...(prev.key === key ? prev : { key }),
        pending: true,
      }));
      try {
        const data = await get<T>(path, {
          ...visibility(privacyShield),
          signal: ctrl.signal,
        });
        if (!ctrl.signal.aborted)
          set({ data, key, updated: new Date().toISOString() });
      } catch (e) {
        if (!ctrl.signal.aborted)
          set((prev) => ({ ...prev, error: failure(e), pending: false }));
      } finally {
        working = false;
      }
    }
    const start = setTimeout(load, rev ? 0 : 5);
    pollRef.current = () => {
      if (!document.hidden) void load();
    };
    return () => {
      clearTimeout(start);
      ctrl.abort();
    };
  }, [path, key, privacyShield, rev]);
  useEffect(() => {
    if (!live || !path) return;
    const poll = () => pollRef.current();
    const timer = setInterval(poll, 30000);
    window.addEventListener("logsentinel:ingest_update", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("logsentinel:ingest_update", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [path, live]);
  return {
    ...(result.key === key ? result : { key, pending: !!path }),
    refresh,
  };
}
export function useDebounce<T>(value: T, delay = 275) {
  const [v, set] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => set(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return v;
}
export function useAction() {
  const [pending, busy] = useState(false),
    mutex = useRef(false);
  const [message, set] = useState<{ text: string; error: boolean }>();
  const run = async (action: () => Promise<unknown>, text = "Saved") => {
    if (mutex.current) return;
    mutex.current = true;
    busy(true);
    set(undefined);
    try {
      await action();
      set({ text, error: false });
    } catch (e) {
      set({ text: failure(e), error: true });
    } finally {
      mutex.current = false;
      busy(false);
    }
  };
  return { run, pending, message };
}
