"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AuthModal } from "./AuthModal";
import { api, type SocialUser } from "@/lib/social";
import { setRemoteList } from "@/lib/mylist";

export interface RegisterPayload {
  email: string;
  username: string;
  displayName: string;
  password: string;
  confirm: string;
}

interface SessionValue {
  user: SocialUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (login: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  requireAuth: (reason?: string) => boolean;
  openAuth: (mode?: "login" | "register", reason?: string) => void;
}

const Ctx = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession outside provider");
  return value;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SocialUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [reason, setReason] = useState<string | undefined>();

  const refresh = useCallback(async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      setRemoteList(Boolean(res.user));
    } catch {
      setUser(null);
      setRemoteList(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /* دمج قائمة الجهاز مع الحساب عند الدخول */
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const local = JSON.parse(localStorage.getItem("cinemator:mylist") ?? "[]") as Array<Record<string, unknown>>;
        const items = Array.isArray(local)
          ? local
              .filter((x) => typeof x?.id === "string")
              .map((x) => ({
                uid: `site:${x.id}`,
                title: String(x.title ?? ""),
                poster: String(x.thumbnail ?? ""),
                kind: x.isSeries ? "series" : "movie",
              }))
          : [];
        if (items.length) await api.listAction("bulk", { items });
        const remote = await api.list();
        if (Array.isArray(remote) && remote.length) {
          const merged = remote.map((row) => ({
            id: String(row.media_uid ?? "").replace(/^site:/, ""),
            title: String(row.title ?? ""),
            thumbnail: String(row.poster ?? ""),
            isSeries: String(row.kind ?? "") === "series",
          }));
          localStorage.setItem("cinemator:mylist", JSON.stringify(merged.slice(0, 300)));
          window.dispatchEvent(new Event("cinemator:mylist-change"));
        }
      } catch {
        /* تجاهل */
      }
    })();
  }, [user]);

  const login = useCallback(
    async (loginName: string, password: string) => {
      await api.login(loginName, password);
      await refresh();
    },
    [refresh],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      await api.register(payload);
      await refresh();
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    try {
      await api.authLogoutSafe();
    } catch {
      /* تجاهل */
    }
    setUser(null);
    setRemoteList(false);
  }, []);

  const openAuth = useCallback((nextMode: "login" | "register" = "login", why?: string) => {
    setMode(nextMode);
    setReason(why);
    setOpen(true);
  }, []);

  const requireAuth = useCallback(
    (why?: string) => {
      if (user) return true;
      openAuth("login", why);
      return false;
    },
    [user, openAuth],
  );

  const value = useMemo<SessionValue>(
    () => ({ user, loading, refresh, login, register, logout, requireAuth, openAuth }),
    [user, loading, refresh, login, register, logout, requireAuth, openAuth],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <AuthModal
        open={open}
        mode={mode}
        reason={reason}
        onModeChange={setMode}
        onClose={() => setOpen(false)}
        onLogin={login}
        onRegister={register}
      />
    </Ctx.Provider>
  );
}
