import React, { useMemo, useState } from 'react';
import { GraduationCap, Search, Pencil, Trash2, UserPlus, ShieldCheck, Image as ImageIcon } from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
  TableHead,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Field,
  inputCls,
  areaCls,
  Toggle,
  SUBJECTS,
} from './ui';
import { StaffMember } from '../types';

interface FormState {
  name: string;
  role: string;
  bio: string;
  image: string;
  subjects: string[];
  availability: string;
  dbVerified: boolean;
  active: boolean;
  order: number;
}

const emptyForm: FormState = {
  name: '',
  role: '',
  bio: '',
  image: '',
  subjects: [],
  availability: '',
  dbVerified: true,
  active: true,
  order: 100,
};

const Tutors: React.FC = () => {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();

  const staff = useLiveQuery<StaffMember>(
    () => query(collection(db, 'staff'), orderBy('order', 'asc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staff.items;
    return staff.items.filter((s) =>
      [s.name, s.role, ...(s.subjects ?? [])].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    );
  }, [staff.items, search]);

  const openEdit = (s: StaffMember | null) => {
    setEditing(s);
    setForm(
      s
        ? {
            name: s.name,
            role: s.role,
            bio: s.bio,
            image: s.image,
            subjects: s.subjects ?? [],
            availability: s.availability ?? '',
            dbVerified: s.dbVerified ?? false,
            active: s.active ?? true,
            order: s.order ?? 100,
          }
        : emptyForm
    );
    setModalOpen(true);
  };

  const toggleSubject = (subject: string) =>
    setForm((f) => ({
      ...f,
      subjects: f.subjects.includes(subject) ? f.subjects.filter((x) => x !== subject) : [...f.subjects, subject],
    }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = {
        name: form.name.trim(),
        role: form.role.trim(),
        bio: form.bio.trim(),
        image: form.image.trim(),
        subjects: form.subjects,
        availability: form.availability.trim(),
        dbVerified: form.dbVerified,
        active: form.active,
        order: Number(form.order) || 100,
        createdAt: serverTimestamp(),
      };
      if (editing) {
        await setDoc(doc(db, 'staff', editing.id), data, { merge: true });
        await logAudit('staff.updated', 'staff', editing.id, `updated ${form.name}`);
      } else {
        await setDoc(doc(db, 'staff', `staff-${Date.now().toString(36)}`), data);
        await logAudit('staff.created', 'staff', undefined, `added ${form.name}`);
      }
      flashMsg(`${form.name} saved — the public Staff page updates instantly.`);
      setModalOpen(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s: StaffMember) => {
    if (!window.confirm(`Remove ${s.name} from the staff directory?`)) return;
    try {
      await deleteDoc(doc(db, 'staff', s.id));
      await logAudit('staff.deleted', 'staff', s.id, `removed ${s.name}`);
      flashMsg('Staff member removed');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Tutor & Staff Management" subtitle="The staff directory powers the public /staff page and tutor assignment.">
        {isAdmin && (
          <button onClick={() => openEdit(null)} className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20 flex items-center space-x-2">
            <UserPlus size={16} />
            <span>Add Staff Member</span>
          </button>
        )}
      </PageHeader>

      <Flash message={flash} />

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, role or subject…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Member', 'Subjects & Availability', 'Directory', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {staff.loading ? (
                <tr><td colSpan={4}><Loading /></td></tr>
              ) : staff.error ? (
                <tr><td colSpan={4} className="p-8"><ErrorPanel message={staff.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((s) => (
                <tr key={s.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      {s.image ? (
                        <img src={s.image} alt="" className="w-12 h-12 rounded-2xl object-cover bg-neutral-100" loading="lazy" />
                      ) : (
                        <div className="w-12 h-12 rounded-2xl bg-secondary/10 flex items-center justify-center text-secondary">
                          <GraduationCap size={20} />
                        </div>
                      )}
                      <div>
                        <p className="font-bold text-neutral-900">{s.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{s.role}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex flex-wrap gap-1 max-w-[220px] mb-2">
                      {(s.subjects ?? []).map((sub) => (
                        <span key={sub} className="px-2 py-0.5 bg-primary/5 text-primary text-[10px] font-black rounded-full">{sub}</span>
                      ))}
                      {(s.subjects ?? []).length === 0 && <span className="text-xs text-neutral-400">No subjects set</span>}
                    </div>
                    <p className="text-xs text-neutral-500 font-medium">{s.availability || 'Availability not set'}</p>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex flex-col gap-2 items-start">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${s.active !== false ? 'bg-green-50 text-green-600' : 'bg-neutral-100 text-neutral-400'}`}>
                        {s.active !== false ? 'Public' : 'Hidden'}
                      </span>
                      {s.dbVerified && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-primary">
                          <ShieldCheck size={12} /> DBS Verified
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEdit(s)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all disabled:opacity-30"
                        aria-label={`Edit ${s.name}`}
                      >
                        <Pencil size={18} />
                      </button>
                      <button
                        onClick={() => remove(s)}
                        disabled={!isAdmin}
                        className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all disabled:opacity-30"
                        aria-label={`Delete ${s.name}`}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={4}>
                    <EmptyState
                      message="The staff directory is empty."
                      hint="Add your real tutors here — they appear on the public /staff page immediately (the old page showed placeholder names)."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit — ${editing.name}` : 'Add Staff Member'}
        subtitle="Shown on the public staff gallery; subjects feed tutor assignment."
        wide
      >
        <form onSubmit={save} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Full Name">
              <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Dr. Sarah Ahmed" />
            </Field>
            <Field label="Job Title">
              <input required maxLength={100} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls} placeholder="e.g. Lead Maths Tutor" />
            </Field>
            <Field label="Photo URL" className="md:col-span-2">
              <div className="relative">
                <ImageIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
                <input
                  type="url"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  className={`${inputCls} pl-12`}
                  placeholder="https://… (leave blank for an initial avatar)"
                />
              </div>
            </Field>
          </div>

          <Field label="Short Bio">
            <textarea required rows={4} maxLength={2000} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={areaCls} placeholder="Qualifications, experience, teaching approach…" />
          </Field>

          <Field label="Subjects (tap to toggle)">
            <div className="flex flex-wrap gap-2">
              {SUBJECTS.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => toggleSubject(sub)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                    form.subjects.includes(sub) ? 'bg-primary text-white border-primary' : 'bg-neutral-50 text-neutral-600 border-neutral-100 hover:bg-neutral-100'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Availability">
              <input maxLength={300} value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} className={inputCls} placeholder="e.g. Mon–Thu 4–8pm, Sat mornings" />
            </Field>
            <Field label="Directory order (lower shows first)">
              <input type="number" min={0} max={999} value={form.order} onChange={(e) => setForm({ ...form, order: Number(e.target.value) })} className={inputCls} />
            </Field>
          </div>

          <div className="flex flex-wrap gap-10">
            <div className="flex items-center space-x-4">
              <Toggle checked={form.dbVerified} onChange={(v) => setForm({ ...form, dbVerified: v })} label="DBS verified" />
              <span className="text-sm font-bold text-neutral-700">DBS verified</span>
            </div>
            <div className="flex items-center space-x-4">
              <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Visible on public site" />
              <span className="text-sm font-bold text-neutral-700">Visible on public site</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Tutors;
