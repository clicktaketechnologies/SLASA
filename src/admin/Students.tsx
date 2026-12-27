import React, { useMemo, useState } from 'react';
import { Users, Search, Pencil, Trash2, UserPlus, GraduationCap } from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { exportCsv, fmtDate } from '../lib/format';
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
  selectCls,
  areaCls,
  YEAR_GROUPS,
  SUBJECTS,
} from './ui';
import { StudentRecord, StudentStatus } from '../types';
import AmsStudentsPanel from './AmsStudentsPanel';

const STATUSES: StudentStatus[] = ['active', 'paused', 'waitlist', 'alumni'];

interface FormState {
  name: string;
  dob: string;
  yearGroup: string;
  parentName: string;
  parentEmail: string;
  parentPhone: string;
  subjects: string[];
  status: StudentStatus;
  notes: string;
}

const emptyForm: FormState = {
  name: '',
  dob: '',
  yearGroup: YEAR_GROUPS[0],
  parentName: '',
  parentEmail: '',
  parentPhone: '',
  subjects: [],
  status: 'active',
  notes: '',
};

const Students: React.FC = () => {
  const { isAdmin } = useAuth();
  const [view, setView] = useState<'enrolled' | 'ams'>('enrolled');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | StudentStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRecord | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();
  const [searchParams] = useSearchParams();

  const students = useLiveQuery<StudentRecord>(
    () => query(collection(db, 'students'), orderBy('createdAt', 'desc')),
    []
  );

  // Deep link: /admin/students?new=1 opens the create modal
  React.useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing(null);
      setForm(emptyForm);
      setModalOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const tutors = useLiveQuery<{ id: string; name: string; role: string; active: boolean }>(
    () => query(collection(db, 'staff'), orderBy('name', 'asc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.items.filter((s) => {
      if (filter !== 'all' && s.status !== filter) return false;
      if (!q) return true;
      return [s.name, s.parentName, s.parentEmail, s.yearGroup, ...(s.subjects ?? [])]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students.items, search, filter]);

  const openEdit = (s: StudentRecord | null) => {
    setEditing(s);
    setForm(
      s
        ? {
            name: s.name,
            dob: s.dob ?? '',
            yearGroup: s.yearGroup,
            parentName: s.parentName,
            parentEmail: s.parentEmail,
            parentPhone: s.parentPhone ?? '',
            subjects: s.subjects ?? [],
            status: s.status,
            notes: (s.notes ?? []).map((n) => n.text).join('\n'),
          }
        : emptyForm
    );
    setModalOpen(true);
  };

  const toggleSubject = (subject: string) => {
    setForm((f) => ({
      ...f,
      subjects: f.subjects.includes(subject) ? f.subjects.filter((x) => x !== subject) : [...f.subjects, subject],
    }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.parentEmail.trim())) {
      flashMsg('Please enter a valid parent e-mail address.');
      return;
    }
    setSaving(true);
    try {
      const data = {
        name: form.name.trim(),
        dob: form.dob || null,
        yearGroup: form.yearGroup,
        parentName: form.parentName.trim(),
        parentEmail: form.parentEmail.trim(),
        parentPhone: form.parentPhone.trim(),
        subjects: form.subjects,
        status: form.status,
        notes: form.notes
          .split('\n')
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t, i) => ({ id: `${Date.now()}-${i}`, author: 'Admin', text: t.slice(0, 500), at: Date.now() })),
        createdAt: editing?.createdAt ?? serverTimestamp(),
      };
      if (editing) {
        await setDoc(doc(db, 'students', editing.id), data, { merge: true });
        await logAudit('student.updated', 'students', editing.id, `updated ${form.name}`);
      } else {
        await setDoc(doc(db, 'students', `stu-${Date.now().toString(36)}`), data);
        await logAudit('student.created', 'students', undefined, `enrolled ${form.name}`);
      }
      flashMsg(`${form.name} saved`);
      setModalOpen(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s: StudentRecord) => {
    if (!window.confirm(`Delete ${s.name}'s record? Payment history stays in the Payments module.`)) return;
    try {
      await deleteDoc(doc(db, 'students', s.id));
      await logAudit('student.deleted', 'students', s.id, `deleted ${s.name}`);
      flashMsg('Student deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const exportStudents = () =>
    exportCsv(
      `slasa-students-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Year Group', 'Parent', 'Parent Email', 'Parent Phone', 'Subjects', 'Status', 'Enrolled'],
      filtered.map((s) => [
        s.name,
        s.yearGroup,
        s.parentName,
        s.parentEmail,
        s.parentPhone ?? '',
        (s.subjects ?? []).join('; '),
        s.status,
        fmtDate(s.createdAt),
      ])
    );

  return (
    <div className="space-y-8">
      <PageHeader title="Student & Parent Management" subtitle="Profiles, assigned subjects, status and internal progress notes.">
        {view === 'enrolled' && <ExportButton onClick={exportStudents} />}
        {isAdmin && view === 'enrolled' && (
          <button onClick={() => openEdit(null)} className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20 flex items-center space-x-2">
            <UserPlus size={16} />
            <span>Add Student</span>
          </button>
        )}
      </PageHeader>

      <Flash message={flash} />

      {/* View switcher: local enrolled students vs AMS (external) records */}
      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {([['enrolled', 'Enrolled (Local)', Users], ['ams', 'AMS Records', GraduationCap]] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setView(key)}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              view === key ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {view === 'ams' ? (
        <AmsStudentsPanel />
      ) : (
        <>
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
          {filtered.length}/{students.items.length}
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
              placeholder="Search by student, parent, subject…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Student', 'Parent Contact', 'Subjects', 'Status', 'Enrolled', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {students.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : students.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={students.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((s) => (
                <tr key={s.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center font-black text-primary text-lg">
                        {(s.name || '?').charAt(0)}
                      </div>
                      <div>
                        <p className="font-bold text-neutral-900">{s.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{s.yearGroup}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <p className="font-bold text-neutral-700 text-sm">{s.parentName}</p>
                    <a href={`mailto:${s.parentEmail}`} className="text-xs text-primary hover:underline font-medium">{s.parentEmail}</a>
                    {s.parentPhone && <p className="text-xs text-neutral-400 font-medium">{s.parentPhone}</p>}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {(s.subjects ?? []).slice(0, 4).map((sub) => (
                        <span key={sub} className="px-2 py-0.5 bg-primary/5 text-primary text-[10px] font-black rounded-full">{sub}</span>
                      ))}
                      {(s.subjects?.length ?? 0) > 4 && <span className="text-[10px] text-neutral-400 font-black">+{s.subjects!.length - 4}</span>}
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6"><StatusBadge status={s.status} /></td>
                  <td className="px-6 md:px-8 py-6 text-sm text-neutral-400 font-medium">{fmtDate(s.createdAt)}</td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEdit(s)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all disabled:opacity-30"
                        title={isAdmin ? 'Edit' : 'Admins only'}
                        aria-label={`Edit ${s.name}`}
                      >
                        <Pencil size={18} />
                      </button>
                      <button
                        onClick={() => remove(s)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all disabled:opacity-30"
                        title={isAdmin ? 'Delete' : 'Admins only'}
                        aria-label={`Delete ${s.name}`}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      message="No students yet."
                      hint="Convert an assessment booking, or add a student manually — parents' details live on the same record."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit — ${editing.name}` : 'Add Student'}
        subtitle="Profile, parent contact and assigned subjects."
        wide
      >
        <form onSubmit={save} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Student Name">
              <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="Child's full name" />
            </Field>
            <Field label="Date of Birth">
              <input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Year Group">
              <select value={form.yearGroup} onChange={(e) => setForm({ ...form, yearGroup: e.target.value })} className={selectCls}>
                {YEAR_GROUPS.map((y) => <option key={y}>{y}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })} className={selectCls}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Parent / Guardian Name">
              <input required maxLength={100} value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} className={inputCls} placeholder="Parent name" />
            </Field>
            <Field label="Parent Email">
              <input required type="email" value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} className={inputCls} placeholder="parent@example.com" />
            </Field>
            <Field label="Parent Phone" className="md:col-span-2">
              <input type="tel" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} className={inputCls} placeholder="07xxxxxxxxx" />
            </Field>
          </div>

          <Field label="Subjects (tap to toggle)">
            <div className="flex flex-wrap gap-2">
              {SUBJECTS.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => toggleSubject(sub)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                    form.subjects.includes(sub)
                      ? 'bg-primary text-white border-primary shadow-md'
                      : 'bg-neutral-50 text-neutral-600 border-neutral-100 hover:bg-neutral-100'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Internal notes (one per line)">
            <textarea rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={areaCls} placeholder="e.g. Working on fractions; parent prefers WhatsApp updates" />
          </Field>

          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Students;
