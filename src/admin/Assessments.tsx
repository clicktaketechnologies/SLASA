import React, { useMemo, useState } from 'react';
import { ClipboardList, Search, CalendarCheck, Mail, Phone, UserPlus, XCircle } from 'lucide-react';
import { collection, query, orderBy, doc, updateDoc, addDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { exportCsv, fmtDate, fmtDateTime } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  TableHead,
  StatusBadge,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  ExportButton,
  Flash,
  useFlash,
  Field,
  inputCls,
  YEAR_GROUPS,
} from './ui';
import { Assessment, AssessmentStatus } from '../types';

const STATUSES: AssessmentStatus[] = ['requested', 'scheduled', 'completed', 'converted', 'cancelled'];

const Assessments: React.FC = () => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | AssessmentStatus>('all');
  const [scheduleFor, setScheduleFor] = useState<Assessment | null>(null);
  const [dateValue, setDateValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();

  const assessments = useLiveQuery<Assessment>(
    () => query(collection(db, 'assessments'), orderBy('createdAt', 'desc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assessments.items.filter((a) => {
      if (filter !== 'all' && a.status !== filter) return false;
      if (!q) return true;
      return [a.parentName, a.email, a.childName, a.childYearGroup, ...(a.subjects ?? [])]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [assessments.items, search, filter]);

  const setStatus = async (a: Assessment, status: AssessmentStatus, extra: object = {}) => {
    try {
      await updateDoc(doc(db, 'assessments', a.id), { status, updatedAt: serverTimestamp(), ...extra });
      await logAudit('assessment.status_change', 'assessments', a.id, `${a.childName}: ${a.status} → ${status}`);
      flashMsg(`${a.childName}'s assessment marked ${status}`);
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const openSchedule = (a: Assessment) => {
    setScheduleFor(a);
    const existing = a.scheduledFor?.seconds ? new Date(a.scheduledFor.seconds * 1000) : new Date(Date.now() + 86400000);
    setDateValue(
      `${existing.getFullYear()}-${String(existing.getMonth() + 1).padStart(2, '0')}-${String(existing.getDate()).padStart(2, '0')}T16:00`
    );
  };

  const confirmSchedule = async () => {
    if (!scheduleFor || !dateValue) return;
    setSaving(true);
    try {
      const ts = Timestamp.fromDate(new Date(dateValue));
      await setStatus(scheduleFor, 'scheduled', { scheduledFor: ts });
      setScheduleFor(null);
    } finally {
      setSaving(false);
    }
  };

  const convertToStudent = async (a: Assessment) => {
    if (!window.confirm(`Enrol ${a.childName}? This creates a student record with the parent details from this booking.`)) return;
    try {
      await addDoc(collection(db, 'students'), {
        name: a.childName,
        yearGroup: a.childYearGroup,
        parentName: a.parentName,
        parentEmail: a.email,
        parentPhone: a.phone,
        subjects: a.subjects ?? [],
        status: 'active',
        notes: [
          { id: `${Date.now()}`, author: 'System', text: `Converted from free assessment booking (${a.mode} preference).`, at: Date.now() },
        ],
        createdAt: serverTimestamp(),
      });
      await setStatus(a, 'converted');
    } catch (err) {
      flashMsg(`Conversion failed: ${(err as Error).message}`);
    }
  };

  const exportAssessments = () => {
    exportCsv(
      `slasa-assessments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Parent', 'Email', 'Phone', 'Child', 'Year Group', 'Subjects', 'Mode', 'Preferred Time', 'Status', 'Scheduled For', 'Created'],
      filtered.map((a) => [
        a.parentName,
        a.email,
        a.phone,
        a.childName,
        a.childYearGroup,
        (a.subjects ?? []).join('; '),
        a.mode,
        a.preferredTime,
        a.status,
        a.scheduledFor ? new Date(a.scheduledFor.seconds * 1000).toISOString() : '',
        a.createdAt ? new Date(a.createdAt.seconds * 1000).toISOString() : '',
      ])
    );
    logAudit('assessment.exported', 'assessments', undefined, `exported ${filtered.length} bookings`);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Free Assessment Bookings" subtitle="Every submission of the public Book-a-Free-Assessment funnel, in real time.">
        <ExportButton onClick={exportAssessments} />
      </PageHeader>

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {(['all', ...STATUSES] as const).map((f) => (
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
        <span className="px-4 text-xs font-bold text-neutral-300">
          {filtered.length}/{assessments.items.length}
        </span>
      </div>

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by parent, child, email or subject…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Booking', 'Contact', 'Child & Subjects', 'Schedule', 'Status', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {assessments.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : assessments.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={assessments.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((a) => (
                <tr key={a.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      <div className="w-12 h-12 rounded-2xl bg-secondary/10 flex items-center justify-center text-secondary">
                        <ClipboardList size={20} />
                      </div>
                      <div>
                        <p className="font-bold text-neutral-900">{a.parentName}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">
                          {a.mode === 'either' ? 'Centre or Online' : a.mode} · {a.preferredTime}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2 text-neutral-500 text-sm font-medium">
                        <Mail size={14} className="text-neutral-300" />
                        <a href={`mailto:${a.email}`} className="hover:text-primary truncate max-w-[160px]">{a.email}</a>
                      </div>
                      <div className="flex items-center space-x-2 text-neutral-500 text-sm font-medium">
                        <Phone size={14} className="text-neutral-300" />
                        <a href={`tel:${a.phone}`} className="hover:text-primary">{a.phone}</a>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <p className="font-bold text-neutral-800 text-sm">{a.childName}</p>
                    <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest">{a.childYearGroup}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(a.subjects ?? []).map((s) => (
                        <span key={s} className="px-2 py-0.5 bg-primary/5 text-primary text-[10px] font-black rounded-full">{s}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">
                    {a.status === 'requested' ? (
                      <button onClick={() => openSchedule(a)} className="text-primary font-bold hover:underline flex items-center gap-1">
                        <CalendarCheck size={15} /> Schedule
                      </button>
                    ) : (
                      <>
                        {a.scheduledFor ? fmtDateTime(a.scheduledFor) : '—'}
                        <p className="text-[10px] text-neutral-400 uppercase font-black tracking-widest mt-1">booked {fmtDate(a.createdAt)}</p>
                      </>
                    )}
                  </td>
                  <td className="px-6 md:px-8 py-6"><StatusBadge status={a.status} /></td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      {a.status === 'scheduled' && (
                        <button
                          onClick={() => setStatus(a, 'completed')}
                          className="px-3 py-2 rounded-xl bg-green-50 text-green-600 text-[10px] font-black uppercase tracking-widest hover:bg-green-100 transition-all"
                        >
                          Completed
                        </button>
                      )}
                      {(a.status === 'completed' || a.status === 'scheduled') && (
                        <button
                          onClick={() => convertToStudent(a)}
                          className="px-3 py-2 rounded-xl bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest hover:bg-primary/20 transition-all inline-flex items-center gap-1"
                        >
                          <UserPlus size={13} /> Enrol
                        </button>
                      )}
                      {a.status !== 'converted' && a.status !== 'cancelled' && (
                        <button
                          onClick={() => setStatus(a, 'cancelled')}
                          className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                          title="Cancel booking"
                          aria-label={`Cancel ${a.childName}`}
                        >
                          <XCircle size={18} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      message="No assessment bookings yet."
                      hint="Share the /book-assessment link — every submission lands here instantly."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <Modal
        open={!!scheduleFor}
        onClose={() => setScheduleFor(null)}
        title={scheduleFor ? `Schedule — ${scheduleFor.childName}` : ''}
        subtitle="Set the date & time for the free assessment session."
      >
        <div className="space-y-6">
          <Field label="Assessment date & time">
            <input
              type="datetime-local"
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-3">
            <button onClick={() => setScheduleFor(null)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button onClick={confirmSchedule} disabled={saving || !dateValue} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : 'Confirm Booking'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Assessments;
