import React, { useMemo, useState } from 'react';
import { MessageSquare, Search, Trash2, Eye, EyeOff, ThumbsUp } from 'lucide-react';
import { collection, query, orderBy, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { logAudit } from '../lib/audit';
import { fmtDate } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  StatCard,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Toggle,
} from './ui';

interface FeedbackDoc {
  id: string;
  parentName: string;
  studentName: string;
  contactNo?: string;
  email?: string;
  comments: string;
  approved?: boolean;
  createdAt?: { seconds: number };
}

const Feedback: React.FC = () => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'live' | 'hidden'>('all');
  const [viewing, setViewing] = useState<FeedbackDoc | null>(null);
  const [flash, flashMsg] = useFlash();

  const feedbacks = useLiveQuery<FeedbackDoc>(
    () => query(collection(db, 'feedbacks'), orderBy('createdAt', 'desc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbacks.items.filter((f) => {
      const hidden = f.approved === false;
      if (filter === 'live' && hidden) return false;
      if (filter === 'hidden' && !hidden) return false;
      if (!q) return true;
      return [f.parentName, f.studentName, f.email, f.comments].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [feedbacks.items, search, filter]);

  const stats = useMemo(
    () => ({
      total: feedbacks.items.length,
      live: feedbacks.items.filter((f) => f.approved !== false).length,
      hidden: feedbacks.items.filter((f) => f.approved === false).length,
    }),
    [feedbacks.items]
  );

  const setApproved = async (f: FeedbackDoc, approved: boolean) => {
    try {
      await updateDoc(doc(db, 'feedbacks', f.id), { approved });
      await logAudit('feedback.moderated', 'feedbacks', f.id, `${f.parentName}: ${approved ? 'approved' : 'hidden'}`);
      flashMsg(approved ? 'Published to the feedback wall' : 'Hidden from the public wall');
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const remove = async (f: FeedbackDoc) => {
    if (!window.confirm(`Delete the feedback from ${f.parentName}?`)) return;
    try {
      await deleteDoc(doc(db, 'feedbacks', f.id));
      await logAudit('feedback.deleted', 'feedbacks', f.id, `deleted ${f.parentName}`);
      flashMsg('Feedback deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Feedback Moderation" subtitle="Parent feedback submitted on the public /feedback wall." />

      <Flash message={flash} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <StatCard title="Total Submissions" value={stats.total} icon={MessageSquare} tone="blue" />
        <StatCard title="Published" value={stats.live} icon={ThumbsUp} tone="green" hint="visible on /feedback" />
        <StatCard title="Hidden" value={stats.hidden} icon={EyeOff} tone="neutral" />
      </div>

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {(['all', 'live', 'hidden'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
              filter === f ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            {f}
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
              placeholder="Search by parent, student or text…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-neutral-50">
                {['Parent', 'Student', 'Feedback', 'Submitted', 'Visible', 'Actions'].map((h, i) => (
                  <th key={h} className={`px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest ${i === 5 ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {feedbacks.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : feedbacks.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={feedbacks.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((f) => (
                <tr key={f.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <p className="font-bold text-neutral-900">{f.parentName}</p>
                    {f.email && <a href={`mailto:${f.email}`} className="text-xs text-primary hover:underline">{f.email}</a>}
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm font-bold text-neutral-700">{f.studentName}</td>
                  <td className="px-6 md:px-8 py-6 max-w-[280px]">
                    <button onClick={() => setViewing(f)} className="text-sm text-neutral-600 leading-relaxed text-left line-clamp-2 hover:text-primary">
                      {f.comments}
                    </button>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-400 font-medium">{fmtDate(f.createdAt)}</td>
                  <td className="px-6 md:px-8 py-6">
                    <Toggle checked={f.approved !== false} onChange={(v) => setApproved(f, v)} label={`Toggle ${f.parentName}`} />
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      <span className={`p-2 rounded-lg ${f.approved !== false ? 'text-green-500' : 'text-neutral-300'}`}>
                        {f.approved !== false ? <Eye size={18} /> : <EyeOff size={18} />}
                      </span>
                      <button onClick={() => remove(f)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label="Delete feedback">
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState message="No feedback submissions yet." hint="The public /feedback page writes here — moderation keeps spam off the wall." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `${viewing.parentName} — feedback` : ''} subtitle={viewing ? `About ${viewing.studentName}${viewing.contactNo ? ` · ${viewing.contactNo}` : ''}` : ''}>
        {viewing && (
          <div className="space-y-6">
            <p className="text-sm text-neutral-700 leading-relaxed bg-neutral-50 p-6 rounded-2xl border border-neutral-100">
              {viewing.comments}
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => { setApproved(viewing, viewing.approved === false); setViewing(null); }}
                className={`px-6 py-3 text-sm font-bold rounded-2xl transition-all ${viewing.approved === false ? 'bg-green-50 text-green-600 hover:bg-green-100' : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200'}`}
              >
                {viewing.approved === false ? 'Publish' : 'Hide'}
              </button>
              <button onClick={() => setViewing(null)} className="btn-primary px-6 py-3 text-sm">Close</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Feedback;
