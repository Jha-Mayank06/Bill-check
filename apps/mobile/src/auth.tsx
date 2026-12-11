import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, User } from './api';

interface AuthState {
  user: User | null;
  ready: boolean;
  login(empId: string, password: string): Promise<User>;
  logout(): Promise<void>;
  setUser(u: User): void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    api
      .restore()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  const login = useCallback(async (empId: string, password: string) => {
    const u = await api.login(empId, password);
    qc.clear();
    setUser(u);
    return u;
  }, [qc]);

  const logout = useCallback(async () => {
    await api.logout();
    qc.clear();
    setUser(null);
  }, [qc]);

  const value = useMemo(() => ({ user, ready, login, logout, setUser }), [user, ready, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

export function useMe() {
  const { user } = useAuth();
  if (!user) throw new Error('Not logged in');
  return user;
}
