import React, { useMemo, useState } from 'react';
import { Users as UsersIcon, Search, ShieldCheck, ShieldAlert, Mail, Trash2 } from 'lucide-react';
import { collection, query, orderBy, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { fmtDate } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  StatusBadge,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
} from './ui';
import { Role } from '../types';

interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt?: { seconds: number };
  lastLogin?: { seconds: number };
}

const ROLES: Role[] = ['super_admin', 'admin', 'staff', 'teacher', 'student', 'parent'];

const roleBadge = (role: string): string => {
  switch (role) {
    case 'super_admin': return 'bg-red-50 text-red-600 border-red-100';
    case 'admin': return 'bg-orange-50 text-orange-600 border-orange-100';
    case 'staff': return 'bg-blue-50 text-blue-600 border-blue-100';
    case 'teacher': return 'bg-purple-50 text-purple-600 border-purple-100';
    case 'student': return 'bg-green-50 text-green-600 border-green-100';
    case 'parent': return 'bg-neutral-50 text-neutral-600 border-neutral-100';
    default: return 'bg-neutral-50 text-neutral-600 border-neutral-100';
  }
};

const Users: React.FC = () => {
  const { isSuperAdmin, user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | Role>('all');
  const [flash, flashMsg] = useFlash();

  const users = useLiveQuery<UserProfile>(() => query(collection(db, 'users'), orderBy('role', 'asc')), []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.items.filter((u) => {
      if (filter !== 'all' && u.role !== filter) return false;
      if (!q) return true;
      return [u.displayName, u.email].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [users.items, search, filter]);

  const canEditRole = (target: UserProfile, newRole: Role): boolean => {
    // Only super admins may grant/touch the super_admin tier,
    // mirrored server-side in Firestore rules.
    if (newRole === 'super_admin' && !isSuperAdmin) return false;
    if (target.role === 'super_admin' && !isSuperAdmin) return false;
    if (target.id === me?.uid && newRole !== target.role) return false; // don't demote yourself
    return true;
  };

  const handleRoleChange = async (u: UserProfile, newRole: Role) => {
    if (!canEditRole(u, newRole)) {
      flashMsg('Only a super admin can grant or change the super_admin role.');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', u.id), { role: newRole });
      await logAudit('user.role_change', 'users', u.id, `${u.email}: ${u.role} → ${newRole}`);
      flashMsg(`${u.displayName || u.email} is now ${newRole.replace('_', ' ')}`);
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const handleDelete = async (u: UserProfile) => {
    if (!isSuperAdmin) return;
    if (u.role === 'super_admin' && !window.confirm('This is a super admin account. Really delete the profile (the Firebase Auth login stays)?')) return;
    if (!window.confirm(`Remove ${u.email}'s profile? Their Firebase Auth login is not deleted.`)) return;
    try {
      await deleteDoc(doc(db, 'users', u.id));
      await logAudit('user.deleted', 'users', u.id, `deleted profile ${u.email}`);
      flashMsg('Profile removed');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Users & Roles" subtitle="Accounts appear here after their first sign-in. Roles gate every admin screen.">
        <a
          href={`mailto:?subject=Your%20Slasa%20Academy%20staff%20account&body=Hello%2C%0A%0APlease%20sign%20up%20at%20https%3A%2F%2Fslasa-uk.web.app%2Flogin%20with%20this%20email%20address%2C%20then%20reply%20so%20we%20can%20grant%20your%20staff%20role.`}
          className="bg-white border border-neutral-200 px-4 py-2.5 rounded-xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center gap-2"
        >
          <Mail size={16} />
          <span>Invite staff</span>
        </a>
      </PageHeader>

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit max-w-full overflow-x-auto">
        {(['all', ...ROLES] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
              filter === f ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            {f.replace('_', ' ')}
          </button>
        ))}
      </div>

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or email…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-neutral-50">
                {['User', 'Current Role', 'Change Role', 'Last Login', 'Actions'].map((h, i) => (
                  <th key={h} className={`px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest ${i === 4 ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {users.loading ? (
                <tr><td colSpan={5}><Loading /></td></tr>
              ) : users.error ? (
                <tr><td colSpan={5} className="p-8"><ErrorPanel message={users.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((u) => (
                <tr key={u.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center font-black text-neutral-400 text-lg">
                        {(u.displayName || u.email || '?').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-bold text-neutral-900">
                          {u.displayName || 'Unnamed User'}
                          {u.id === me?.uid && <span className="ml-2 text-[10px] font-black uppercase text-primary">(you)</span>}
                        </p>
                        <a href={`mailto:${u.email}`} className="text-xs text-neutral-400 font-medium hover:text-primary flex items-center gap-1">
                          <Mail size={11} /> {u.email}
                        </a>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${roleBadge(u.role)}`}>
                      {u.role.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <select
                      value={u.role}
                      onChange={(e) => handleRoleChange(u, e.target.value as Role)}
                      disabled={!isSuperAdmin && u.role === 'super_admin'}
                      className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border-none bg-neutral-50 focus:ring-2 focus:ring-primary/20 cursor-pointer"
                      aria-label={`Role for ${u.email}`}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r} disabled={!canEditRole(u, r)}>{r.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">
                    {u.lastLogin ? fmtDate(u.lastLogin) : 'Never'}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      {u.role === 'super_admin' ? (
                        <span className="p-2 text-primary" title="Super admin"><ShieldCheck size={18} /></span>
                      ) : (
                        <span className="p-2 text-neutral-200" title="Standard role"><ShieldAlert size={18} /></span>
                      )}
                      {isSuperAdmin && u.id !== me?.uid && (
                        <button onClick={() => handleDelete(u)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label={`Delete ${u.email}`}>
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      message="No user profiles yet."
                      hint="Profiles are created automatically at first sign-in — sign up once, then grant the role here."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <div className="bg-white rounded-[2rem] border border-neutral-100 p-6 flex items-start gap-4">
        <div className="bg-primary/5 p-3 rounded-2xl text-primary"><UsersIcon size={18} /></div>
        <p className="text-xs text-neutral-500 leading-relaxed">
          <strong className="text-neutral-700">How roles work:</strong> super_admin manages everything including the
          super_admin tier; admin manages all academy data; staff runs leads, assessments, students and schedule;
          teachers see their own sessions and lessons; students and parents get their portals. Public sign-up can only
          create student/parent accounts — staff roles are granted here. All of this is enforced again in Firestore
          rules, so the client is never the only line of defence.
        </p>
      </div>
    </div>
  );
};

export default Users;
