import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

/* ---------------- hash router ---------------- */
const parseHash = () => {
  const h = window.location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path, parts: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
};

export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const h = () => { setRoute(parseHash()); };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return route;
}
export const go = (path) => { window.location.hash = path; };

/* ---------------- app data ---------------- */
const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ user, children, onSignOut }) {
  const [lookups, setLookups] = useState(null);
  const [settings, setSettings] = useState(null);
  const refresh = useCallback(async () => {
    const [l, s] = await Promise.all([api.get('/lookups'), api.get('/settings')]);
    setLookups(l);
    setSettings(s);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const cats = useCallback((module) => (lookups?.categories || []).filter((c) => c.module === module), [lookups]);
  const fields = useCallback((module) => (lookups?.custom_fields || []).filter((c) => c.module === module), [lookups]);
  const clientById = useCallback((id) => lookups?.clients.find((c) => c.id === Number(id)), [lookups]);
  const branches = lookups?.branches || [];
  const branchById = useCallback((id) => (lookups?.branches || []).find((b) => b.id === Number(id)) || null, [lookups]);
  return (
    <AppCtx.Provider value={{ user, lookups, settings, setSettings, refresh, cats, fields, clientById, branches, branchById, onSignOut, isAdmin: user.role === 'admin' }}>
      {children}
    </AppCtx.Provider>
  );
}

/* ---------------- data hook ---------------- */
export function useFetch(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api.get(path)); setError(null); } catch (e) { setError(e); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, error, loading, reload: load };
}
