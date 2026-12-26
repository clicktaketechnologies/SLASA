import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Users as UsersIcon, Search, ShieldCheck, ShieldAlert, Mail, Trash2, UserPlus, KeyRound, Activity } from 'lucide-react';
import { api, toSeconds } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { fmtDate, fmtDateTime } from '../lib/format';
import {
  PageHeader,
  DataTableCard,
  TableHead,
  StatusBadge,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Modal,
  Field,
  inputCls,
  selectCls,
} from './ui';
import { Role } from '../types';

/**
 * Users & Roles — panel logins now live in the Turso database
 * (users table) and are managed through /api/auth/users.
 * Every sign-in attempt is recorded and shown below.
 */

interface DbUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  phone: string;
  status: 'active' | 'disabled';
  createdAt?: { __type: 'date'; iso: string } | null;
  lastLogin?: { __type: 'date'; iso: string } | null;
}

interface LoginEvent {
  id: string;
  email: string;
  role: string | null;
  success: boolean;
  reason: string;
  ip: string;
  createdAt: { __type: 'date'; iso: string };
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

const reasonLabel = (reason: string): string => {
  switch (reason) {
    case 'login': return 'Sign in';
    case 'signup': return 'Sign up';
    case 'logout': return 'Sign out';
    case 'wrong-password': return 'Wrong password';
    case 'unknown-email': return 'Unknown email';
    case 'disabled': return 'Account disabled';
    case 'password_changed': return 'Password changed';
    case 'seed': return 'Seeded';
    default: return reason || '—';
  }
};

const Users: React.FC = () => {
  const { isSuperAdmin, isAdmin, user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | Role>('all');
  const [flash, flashMsg] = useFlash();
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<DbUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<LoginEvent[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<DbUser | null>(null);
  const [newUser, setNewUser] = useState({ email: '', password: '', displayName: '', role: 'staff' as Role });
  const [resetPassword, setResetPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, e] = await Promise.all([
        api.get<{ users: DbUser[] }>('/api/auth/users'),
        isAdmin ? api.get<{ events: LoginEvent[] }>('/api/auth/login-events?limit=25') : Promise.resolve({ events: [] as LoginEvent[] }),
      ]);
      setUsers(u.users);
      setEvents(e.events);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filter !== 'all' && u.role !== filter) return false;
      if (!q) return true;
      return [u.displayName, u.email].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [users, search, filter]);

  const canEditRole = (target: DbUser, newRole: Role): boolean => {
    // Only super admins may grant/touch the super_admin tier,
    // mirrored server-side in the API.
    if (!isSuperAdmin) return false;
    if (newRole === 'super_admin' && !isSuperAdmin) return false;
    if (target.role === 'super_admin' && !isSuperAdmin) return false;
    if (target.id === me?.uid && newRole !== target.role) return false; // don't demote yourself
    return true;
  };

  const handleRoleChange = async (u: DbUser, newRole: Role) => {
    if (!canEditRole(u, newRole)) {
      flashMsg('Only a super admin can grant or change the super_admin role.');
      return;
    }
    try {
      await api.patch(`/api/auth/users/${u.id}`, { role: newRole });
      await logAudit('user.role_change', 'users', u.id, `${u.email}: ${u.role} → ${newRole}`);
      flashMsg(`${u.displayName || u.email} is now ${newRole.replace('_', ' ')}`);
      load();
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const handleStatusToggle = async (u: DbUser) => {
    if (!isSuperAdmin) return;
    try {
      const next = u.status === 'active' ? 'disabled' : 'active';
      await api.patch(`/api/auth/users/${u.id}`, { status: next });
      await logAudit(next === 'disabled' ? 'user.disabled' : 'user.enabled', 'users', u.id, `${u.email} ${next}`);
      flashMsg(`${u.displayName || u.email} is now ${next}`);
      load();
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const handleDelete = async (u: DbUser) => {
    if (!isSuperAdmin) return;
    if (!window.confirm(`Permanently delete the panel login for ${u.email}? This cannot be undone.`)) return;
    try {
      await api.del(`/api/auth/users/${u.id}`);
      await logAudit('user.deleted', 'users', u.id, `deleted panel login ${u.email}`);
      flashMsg('Panel login removed');
      load();
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setBusy(true);
    try {
      await api.post('/api/auth/users', newUser);
      await logAudit('user.created', 'users', undefined, `${newUser.email} (${newUser.role})`);
      flashMsg(`Panel login created for ${newUser.email}`);
      setCreateOpen(false);
      setNewUser({ email: '', password: '', displayName: '', role: 'staff' });
      load();
    } catch (err) {
      flashMsg(`Create failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || !isSuperAdmin) return;
    setBusy(true);
    try {
      await api.patch(`/api/auth/users/${resetTarget.id}`, { password: resetPassword });
      await logAudit('user.password_reset', 'users', resetTarget.id, `password reset for ${resetTarget.email}`);
      flashMsg(`Password reset for ${resetTarget.email}. Their other sessions were signed out.`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      flashMsg(`Reset failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Users & Roles" subtitle="Every panel login is stored in the database. Roles gate every admin screen.">
        <button
          onClick={() => setCreateOpen(true)}
          disabled={!isSuperAdmin}
          className="btn-primary px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <UserPlus size={16} />
          <span>New panel login</span>
        </button>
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
                <th className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest text-left">User</th>
                <th className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest text-left">Current Role</th>
                <th className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest text-left">Change Role</th>
                <th className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest text-left">Last Login</th>
                <th className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr><td colSpan={5}><Loading /></td></tr>
              ) : error ? (
                <tr><td colSpan={5} className="p-8"><ErrorPanel message={error} /></td></tr>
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
                    {u.status === 'disabled' && <span className="block mt-2"><StatusBadge status="archived" /></span>}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <select
                      value={u.role}
                      onChange={(e) => handleRoleChange(u, e.target.value as Role)}
                      disabled={!isSuperAdmin}
                      className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border-none bg-neutral-50 focus:ring-2 focus:ring-primary/20 cursor-pointer disabled:opacity-50"
                      aria-label={`Role for ${u.email}`}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r} disabled={!canEditRole(u, r)}>{r.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">
                    {u.lastLogin ? fmtDate(toSeconds(u.lastLogin)) : 'Never'}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      {isSuperAdmin && (
                        <button
                          onClick={() => setResetTarget(u)}
                          className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all"
                          title="Reset password"
                          aria-label={`Reset password for ${u.email}`}
                        >
                          <KeyRound size={18} />
                        </button>
                      )}
                      {isSuperAdmin && u.id !== me?.uid && (
                        <button
                          onClick={() => handleStatusToggle(u)}
                          className={`p-2 rounded-lg transition-all ${u.status === 'active' ? 'text-neutral-400 hover:text-orange-500 hover:bg-orange-50' : 'text-green-500 hover:bg-green-50'}`}
                          title={u.status === 'active' ? 'Disable login' : 'Re-enable login'}
                          aria-label={`${u.status === 'active' ? 'Disable' : 'Enable'} ${u.email}`}
                        >
                          <ShieldAlert size={18} />
                        </button>
                      )}
                      {u.role === 'super_admin' ? (
                        <span className="p-2 text-primary" title="Super admin"><ShieldCheck size={18} /></span>
                      ) : null}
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
                      message="No user accounts yet."
                      hint="Super admins can create panel logins directly with the button above."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      {/* ---- login activity (stored in the database) ---- */}
      {isAdmin && (
        <DataTableCard>
          <div className="p-8 border-b border-neutral-100 flex items-center gap-3">
            <div className="bg-primary/5 p-3 rounded-2xl text-primary"><Activity size={20} /></div>
            <div>
              <h3 className="font-black text-neutral-900 text-lg tracking-tight">Panel Login Activity</h3>
              <p className="text-xs text-neutral-400 font-medium">Every sign-in attempt is recorded in the database — successes and failures.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <TableHead cols={['When', 'Account', 'Role', 'Result', 'IP']} />
              <tbody className="divide-y divide-neutral-100">
                {events.length === 0 ? (
                  <tr><td colSpan={5}><EmptyState message="No sign-in activity recorded yet." /></td></tr>
                ) : events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-neutral-50 transition-all">
                    <td className="px-6 md:px-8 py-4 text-sm text-neutral-500 font-medium">{fmtDateTime(toSeconds(ev.createdAt))}</td>
                    <td className="px-6 md:px-8 py-4 text-sm font-bold text-neutral-800">{ev.email || '—'}</td>
                    <td className="px-6 md:px-8 py-4">
                      {ev.role ? <StatusBadge status={ev.role} /> : <span className="text-xs text-neutral-300">—</span>}
                    </td>
                    <td className="px-6 md:px-8 py-4">
                      {ev.success ? (
                        <span className="text-green-600 font-bold text-xs uppercase tracking-widest">Success</span>
                      ) : (
                        <span className="text-red-500 font-bold text-xs uppercase tracking-widest">{reasonLabel(ev.reason)}</span>
                      )}
                    </td>
                    <td className="px-6 md:px-8 py-4 text-xs text-neutral-400 font-mono">{ev.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataTableCard>
      )}

      <div className="bg-white rounded-[2rem] border border-neutral-100 p-6 flex items-start gap-4">
        <div className="bg-primary/5 p-3 rounded-2xl text-primary"><UsersIcon size={18} /></div>
        <p className="text-xs text-neutral-500 leading-relaxed">
          <strong className="text-neutral-700">How roles work:</strong> super_admin manages everything including the
          super_admin tier; admin manages all academy data; staff runs leads, assessments, students and schedule;
          teachers see their own sessions and lessons; students and parents get their portals. Public sign-up can only
          create student/parent accounts — staff roles are granted here. All of this is enforced again by the API
          server, so the client is never the only line of defence. Passwords are stored as scrypt hashes; sessions are
          httpOnly cookies that can be revoked instantly by disabling a login.
        </p>
      </div>

      {/* ---- create panel login modal ---- */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New Panel Login" subtitle="Create a staff, teacher, admin or portal account">
        <form onSubmit={handleCreate} className="space-y-5">
          <Field label="Full name">
            <input required maxLength={100} value={newUser.displayName} onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })} className={inputCls} placeholder="e.g. Ayesha Rahman" />
          </Field>
          <Field label="Email address">
            <input required type="email" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className={inputCls} placeholder="name@slasa.co.uk" />
          </Field>
          <Field label="Temporary password">
            <input required type="text" minLength={6} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className={inputCls} placeholder="At least 6 characters — ask them to change it" />
          </Field>
          <Field label="Role">
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })} className={selectCls}>
              {ROLES.map((r) => (
                <option key={r} value={r}>{r.replace('_', ' ')}</option>
              ))}
            </select>
          </Field>
          <button type="submit" disabled={busy} className="btn-primary w-full py-4 font-bold flex items-center justify-center gap-2">
            <UserPlus size={18} />
            <span>{busy ? 'Creating…' : 'Create login'}</span>
          </button>
          <p className="text-[11px] text-neutral-400 leading-relaxed">
            The new login is stored in the database immediately. Disabling or deleting a login signs it out everywhere
            right away.
          </p>
        </form>
      </Modal>

      {/* ---- reset password modal ---- */}
      <Modal open={!!resetTarget} onClose={() => setResetTarget(null)} title="Reset Password" subtitle={resetTarget ? `Set a new password for ${resetTarget.email}` : ''}>
        <form onSubmit={handleReset} className="space-y-5">
          <Field label="New password">
            <input required type="text" minLength={6} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} className={inputCls} placeholder="At least 6 characters" />
          </Field>
          <button type="submit" disabled={busy} className="btn-primary w-full py-4 font-bold flex items-center justify-center gap-2">
            <KeyRound size={18} />
            <span>{busy ? 'Saving…' : 'Reset password'}</span>
          </button>
          <p className="text-[11px] text-neutral-400 leading-relaxed">
            All of this account's active sessions will be signed out and the new password takes effect immediately.
          </p>
        </form>
      </Modal>
    </div>
  );
};

export default Users;
