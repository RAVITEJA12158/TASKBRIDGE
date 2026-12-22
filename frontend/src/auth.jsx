import { createContext, useContext, useEffect, useState } from "react";
import { api, setToken, getToken } from "./api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) return setReady(true);
    api("/auth/me").then((d) => setUser(d.user)).catch((e) => { if (e.status === 401) setToken(null); }).finally(() => setReady(true));
  }, []);

  const enter = (d) => { setToken(d.token); setUser(d.user); };
  const value = {
    user, ready,
    login: async (body) => enter(await api("/auth/login", { method: "POST", body })),
    register: async (body) => enter(await api("/auth/register", { method: "POST", body })),
    logout: () => { setToken(null); setUser(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
