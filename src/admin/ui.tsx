import React, { useEffect, useMemo, useState } from 'react';
import { onSnapshot, Query, QueryDocumentSnapshot } from 'firebase/firestore';
import { AlertCircle, Loader2, X, ArrowDownRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// ============================================================
// Shared admin UI primitives + data hooks.
// Keeps every admin page consistent and compact.
// ============================================================

/** Live Firestore subscription with loading / error states. */
export function useLiveQuery<T>(
  makeQuery: () => Query,
  deps: unknown[]
): { items: T[]; loading: boolean; error: string | null } {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(deps);

  useEffect(() => {
    setLoading(true);
    setError(null);
    let unsub = () => undefined as void;
    try {
      unsub = onSnapshot(
        makeQuery(),
        (snap) => {
          setItems(snap.docs.map((d: QueryDocumentSnapshot) => ({ id: d.id, ...d.data() })) as T[]);
          setLoading(false);
        },
        (err) => {
          setError(err.message || 'Permission denied');
          setLoading(false);
        }
      );
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { items, loading, error };
}

export const PageHeader: React.FC<{
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
    <div>
      <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">{title}</h1>
      <p className="text-neutral-500 font-medium">{subtitle}</p>
    </div>
    {children && <div className="flex items-center flex-wrap gap-3">{children}</div>}
  </div>
);

export const StatCard: React.FC<{
  title: string;
  value: string | number;
  icon: React.ElementType;
  tone: 'blue' | 'green' | 'purple' | 'orange' | 'red' | 'neutral';
  hint?: string;
}> = ({ title, value, icon: Icon, tone, hint }) => {
  const tones: Record<string, string> = {
    blue: 'text-blue-600 bg-blue-50',
    green: 'text-green-600 bg-green-50',
    purple: 'text-purple-600 bg-purple-50',
    orange: 'text-orange-600 bg-orange-50',
    red: 'text-red-600 bg-red-50',
    neutral: 'text-neutral-600 bg-neutral-100',
  };
  return (
    <div className="bg-white p-6 rounded-[2.5rem] border border-neutral-100 shadow-sm hover:shadow-md transition-all">
      <div className={`inline-flex p-4 rounded-2xl mb-6 ${tones[tone]}`}>
        <Icon size={24} />
      </div>
      <h3 className="text-neutral-400 text-xs font-black uppercase tracking-widest mb-1">{title}</h3>
      <p className="text-3xl font-black text-neutral-900 tracking-tight">{value}</p>
      {hint && <p className="text-xs text-neutral-400 font-medium mt-2">{hint}</p>}
    </div>
  );
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className = '' }) => {
  const palette: Record<string, string> = {
    new: 'bg-blue-50 text-blue-600',
    requested: 'bg-blue-50 text-blue-600',
    scheduled: 'bg-orange-50 text-orange-600',
    contacted: 'bg-orange-50 text-orange-600',
    booked: 'bg-purple-50 text-purple-600',
    completed: 'bg-green-50 text-green-600',
    enrolled: 'bg-green-50 text-green-600',
    converted: 'bg-green-50 text-green-600',
    paid: 'bg-green-50 text-green-600',
    active: 'bg-green-50 text-green-600',
    present: 'bg-green-50 text-green-600',
    pending: 'bg-orange-50 text-orange-600',
    late: 'bg-orange-50 text-orange-600',
    submitted: 'bg-blue-50 text-blue-600',
    checked: 'bg-green-50 text-green-600',
    answered: 'bg-green-50 text-green-600',
    open: 'bg-orange-50 text-orange-600',
    easy: 'bg-green-50 text-green-600',
    medium: 'bg-orange-50 text-orange-600',
    hard: 'bg-red-50 text-red-600',
    paid_full: 'bg-green-50 text-green-600',
    paused: 'bg-orange-50 text-orange-600',
    waitlist: 'bg-purple-50 text-purple-600',
    lost: 'bg-red-50 text-red-600',
    overdue: 'bg-red-50 text-red-600',
    cancelled: 'bg-neutral-100 text-neutral-500',
    archived: 'bg-neutral-100 text-neutral-500',
    absent: 'bg-red-50 text-red-600',
    excused: 'bg-neutral-100 text-neutral-500',
    alumni: 'bg-neutral-100 text-neutral-500',
  };
  return (
    <span
      className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
        palette[status] ?? 'bg-neutral-100 text-neutral-500'
      } ${className}`}
    >
      {status}
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, wide, children }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-neutral-900/60 backdrop-blur-sm"
          aria-hidden
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`bg-white ${wide ? 'max-w-5xl' : 'max-w-2xl'} w-full max-h-[90vh] overflow-y-auto rounded-[3rem] shadow-2xl relative z-10`}
        >
          <div className="p-8 md:p-10">
            <div className="flex items-start justify-between mb-8 gap-6">
              <div>
                <h2 className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight">{title}</h2>
                {subtitle && <p className="text-neutral-500 font-medium mt-1 text-sm">{subtitle}</p>}
              </div>
              <button onClick={onClose} className="p-3 text-neutral-400 hover:bg-neutral-100 rounded-full transition-all" aria-label="Close">
                <X size={24} />
              </button>
            </div>
            {children}
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export const EmptyState: React.FC<{ message: string; hint?: string }> = ({ message, hint }) => (
  <div className="flex flex-col items-center justify-center text-neutral-400 py-16 px-6">
    <AlertCircle size={44} className="mb-4 opacity-20" />
    <p className="font-bold">{message}</p>
    {hint && <p className="text-xs font-medium mt-2 text-neutral-300 max-w-sm text-center">{hint}</p>}
  </div>
);

export const Loading: React.FC = () => (
  <div className="flex items-center justify-center py-16">
    <Loader2 className="animate-spin text-primary" size={32} />
  </div>
);

/** Shimmering skeleton block used for async panel loading states (AMS sync). */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse rounded-2xl bg-neutral-100 ${className}`} aria-hidden />
);

/** Row of skeleton lines for table-like loading states. */
export const SkeletonRows: React.FC<{ rows?: number; className?: string }> = ({ rows = 4, className = '' }) => (
  <div className={`space-y-3 ${className}`} role="status" aria-label="Loading">
    {Array.from({ length: rows }).map((_, i) => (
      <Skeleton key={i} className="h-14 w-full" />
    ))}
  </div>
);

export const ErrorPanel: React.FC<{ message: string }> = ({ message }) => (
  <div className="bg-red-50 border border-red-100 text-red-600 p-6 rounded-3xl text-sm font-bold flex items-start space-x-3">
    <AlertCircle size={20} className="shrink-0 mt-0.5" />
    <span>{message}</span>
  </div>
);

export const DataTableCard: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm overflow-hidden">{children}</div>
);

export const TableHead: React.FC<{ cols: string[]; alignRight?: boolean }> = ({ cols, alignRight }) => (
  <thead>
    <tr className="bg-neutral-50">
      {cols.map((c) => (
        <th
          key={c}
          className={`px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest ${
            alignRight && c === cols[cols.length - 1] ? 'text-right' : 'text-left'
          }`}
        >
          {c}
        </th>
      ))}
    </tr>
  </thead>
);

/** Toggle switch that actually holds state (v1 Settings toggles were decorative). */
export const Toggle: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`w-14 h-8 rounded-full relative transition-all shrink-0 ${checked ? 'bg-primary' : 'bg-neutral-300'}`}
  >
    <span className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${checked ? 'left-7' : 'left-1'}`} />
  </button>
);

export const ExportButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    onClick={onClick}
    className="bg-white border border-neutral-200 px-4 py-2.5 rounded-xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center space-x-2"
  >
    <ArrowDownRight size={16} />
    <span>Export CSV</span>
  </button>
);

export const Field: React.FC<{
  label: string;
  children: React.ReactNode;
  className?: string;
}> = ({ label, children, className = '' }) => (
  <div className={`space-y-2 ${className}`}>
    <label className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-1">{label}</label>
    {children}
  </div>
);

export const inputCls =
  'w-full bg-neutral-100 border-none rounded-2xl px-5 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none';
export const selectCls =
  'w-full bg-neutral-100 border-none rounded-2xl px-5 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none cursor-pointer';
export const areaCls =
  'w-full bg-neutral-100 border-none rounded-2xl px-5 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 transition-all outline-none leading-relaxed';

/** Small inline toast for write feedback. */
export const useFlash = (): [string | null, (m: string) => void] => {
  const [msg, setMsg] = useState<string | null>(null);
  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(null), 3200);
  };
  return [msg, flash];
};

export const Flash: React.FC<{ message: string | null; tone?: 'success' | 'error' }> = ({ message, tone = 'success' }) => {
  const cls =
    tone === 'success'
      ? 'bg-green-50 border border-green-100 text-green-700'
      : 'bg-red-50 border border-red-100 text-red-600';
  if (!message) return null;
  return (
    <div role="status" className={`${cls} p-4 rounded-2xl text-sm font-bold`}>
      {message}
    </div>
  );
};

export const YEAR_GROUPS = ['KS1 (Y1-2)', 'KS2 (Y3-6)', 'KS3 (Y7-9)', 'GCSE (Y10-11)', '11+ Prep', 'SATs', 'Adult / Other'];
export const SUBJECTS = ['Maths', 'English', 'Science', '11+ Verbal', '11+ Non-Verbal', 'SATs', 'Urdu', 'Other'];
