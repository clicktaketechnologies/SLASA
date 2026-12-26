import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, SessionUser } from '../lib/api';
import { auth } from '../firebase';
import { Role } from '../types';

/**
 * Session-based auth (Turso-backed).
 *
 * The signed-in user is provided by the API server (httpOnly
 * session cookie) instead of Firebase Auth. The `auth` singleton
 * (src/firebase.ts) mirrors the session so portals can keep
 * reading auth.currentUser just like before.
 */
interface AuthState {
  user: SessionUser | null;
  role: Role | null;
  loading: boolean;
  isAdmin: boolean; // super_admin | admin
  isStaff: boolean; // ...+ staff
  isSuperAdmin: boolean;
  logout: () => Promise<void>;
  applyUser: (user: SessionUser | null) => void;
}

const AuthContext = createContext<AuthState>({
  user: null,
  role: null,
  loading: true,
  isAdmin: false,
  isStaff: false,
  isSuperAdmin: false,
  logout: async () => undefined,
  applyUser: () => undefined,
});

export const OWNER_EMAIL = 'clicktaketechnologies@gmail.com';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Track the auth singleton (Login sets it after a successful
    // sign-in, logout clears it).
    const unsub = auth.onAuthStateChanged((u) => {
      setUser(u);
      setRole((u?.role as Role) ?? null);
    });

    // Bootstrap: restore the session from the httpOnly cookie.
    api
      .get<{ user: SessionUser }>('/api/auth/me')
      .then((r) => auth._setUser(r.user))
      .catch(() => auth._setUser(null))
      .finally(() => setLoading(false));

    return () => {
      unsub();
    };
  }, []);

  const applyUser = (u: SessionUser | null) => {
    auth._setUser(u);
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      /* clearing locally anyway */
    }
    auth._setUser(null);
    setRole(null);
  };

  const isAdmin = role === 'super_admin' || role === 'admin';
  const isStaff = isAdmin || role === 'staff';

  return (
    <AuthContext.Provider
      value={{ user, role, loading, isAdmin, isStaff, isSuperAdmin: role === 'super_admin', logout, applyUser }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthState => useContext(AuthContext);
