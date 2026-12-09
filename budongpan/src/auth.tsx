import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Config, type Me } from "./api";
import { disablePush } from "./pwa";

type Ctx = {
  me: Me | null;
  config: Config | null;
  ready: boolean;
  setMe: (m: Me | null) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const r = await api.get<{ user: Me | null }>("/auth/me").catch(() => ({ user: null }));
    setMe(r.user);
  }, []);

  useEffect(() => {
    Promise.all([refresh(), api.get<Config>("/config").then(setConfig).catch(() => null)]).finally(() => setReady(true));
  }, [refresh]);

  const logout = useCallback(async () => {
    await disablePush();
    await api.post("/auth/logout");
    // 공용 PC: 이 탭에 남은 댓글 초안도 같이 지워요
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith("bp_draft_c_")) sessionStorage.removeItem(k);
    } catch { /* 저장소를 못 쓰면 넘어가요 */ }
    setMe(null);
  }, []);

  return <AuthCtx.Provider value={{ me, config, ready, setMe, refresh, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
