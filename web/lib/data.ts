"use client";
// Client-side loading of the precomputed JSON, with an in-memory cache shared by all components.
import { useEffect, useState } from "react";

const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

export function fetchData<T>(path: string): Promise<T> {
  if (cache.has(path)) return Promise.resolve(cache.get(path) as T);
  let p = inflight.get(path);
  if (!p) {
    p = fetch(`/data/${path}`)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${path}`);
        return r.json();
      })
      .then((j) => {
        cache.set(path, j);
        inflight.delete(path);
        return j;
      })
      .catch((e) => {
        inflight.delete(path);
        throw e;
      });
    inflight.set(path, p);
  }
  return p as Promise<T>;
}

export function peekData<T>(path: string): T | undefined {
  return cache.get(path) as T | undefined;
}

/** Load a JSON file; `data` keeps the previous value while a new path loads, so views morph instead of blanking. */
export function useData<T>(path: string | null, initial?: T): { data: T | undefined; loading: boolean; error: Error | null } {
  if (initial !== undefined && path && !cache.has(path)) cache.set(path, initial);
  const [state, setState] = useState<{ path: string | null; data: T | undefined; error: Error | null }>(() => ({
    path,
    data: path ? peekData<T>(path) : undefined,
    error: null,
  }));
  useEffect(() => {
    if (!path) return;
    let live = true;
    const hit = peekData<T>(path);
    if (hit !== undefined) {
      setState({ path, data: hit, error: null });
      return;
    }
    fetchData<T>(path)
      .then((d) => live && setState({ path, data: d, error: null }))
      .catch((e: Error) => live && setState((s) => ({ ...s, path, error: e })));
    return () => {
      live = false;
    };
  }, [path]);
  return { data: state.data, loading: state.path !== path || (state.data === undefined && !state.error), error: state.error };
}
