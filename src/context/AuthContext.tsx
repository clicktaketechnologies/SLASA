import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Role } from '../types';

interface AuthState {
  user: User | null;
  role: Role | null;
  loading: boolean;
  isAdmin: boolean; // super_admin | admin
  isStaff: boolean; // ...+ staff
  isSuperAdmin: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  role: null,
  loading: true,
  isAdmin: false,
  isStaff: false,
  isSuperAdmin: false,
  logout: async () => undefined,
});

export const OWNER_EMAIL = 'clicktaketechnologies@gmail.com';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setRole(null);
        setLoading(false);
        return;
      }
      try {
        const ref = doc(db, 'users', u.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          setRole((snap.data().role as Role) ?? null);
          // Record real last-login for the Users admin screen.
          setDoc(ref, { lastLogin: serverTimestamp() }, { merge: true }).catch(() => undefined);
        } else if (u.email === OWNER_EMAIL && u.emailVerified !== false) {
          // Owner bootstrap (README "Method B"): first sign-in of the
          // owner Google account provisions its super_admin profile.
          await setDoc(ref, {
            uid: u.uid,
            email: u.email,
            displayName: u.displayName || 'Super Admin',
            role: 'super_admin',
            createdAt: serverTimestamp(),
          });
          setRole('super_admin');
        } else {
          setRole(null);
        }
      } catch {
        setRole(null);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  const logout = async () => {
    await signOut(auth);
    setRole(null);
  };

  const isAdmin = role === 'super_admin' || role === 'admin';
  const isStaff = isAdmin || role === 'staff';

  return (
    <AuthContext.Provider
      value={{ user, role, loading, isAdmin, isStaff, isSuperAdmin: role === 'super_admin', logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthState => useContext(AuthContext);
