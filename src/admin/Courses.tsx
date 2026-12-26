import React, { useMemo, useState } from 'react';
import { BookOpen, Search, Pencil, Trash2, Plus, ExternalLink, Eye, EyeOff } from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../firebase';
import { logAudit } from '../lib/audit';
import { fmtMoney } from '../lib/format';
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
  selectCls,
  areaCls,
  Toggle,
} from './ui';
import { Course, SessionMode } from '../types';
import { COURSES } from '../constants';

const CATEGORIES = ['KS1', 'KS2', 'KS3', 'GCSE', '11+', 'SATs', 'Urdu', 'Other'];
const ICONS = ['BookOpen', 'GraduationCap', 'Users', 'Award', 'Target', 'Languages', 'Star'];

interface FormState {
  title: string;
  slug: string;
  category: string;
  description: string;
  fullDescription: string;
  syllabus: string;
  duration: string;
  timings: string;
  hourlyFee: string;
  monthlyFee: string;
  icon: string;
  seoContent: string;
  programFocus: string;
  sortOrder: number;
  active: boolean;
  modes: SessionMode[];
}

const emptyForm: FormState = {
  title: '',
  slug: '',
  category: 'KS2',
  description: '',
  fullDescription: '',
  syllabus: '',
  duration: 'Ongoing',
  timings: 'Mon-Fri: 4pm - 7pm',
  hourlyFee: '',
  monthlyFee: '',
  icon: 'BookOpen',
  seoContent: '',
  programFocus: '',
  sortOrder: 100,
  active: true,
  modes: ['centre'],
};

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const AdminCourses: React.FC = () => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();

  const courses = useLiveQuery<Course>(
    () => query(collection(db, 'courses'), orderBy('sortOrder', 'asc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return courses.items;
    return courses.items.filter((c) => [c.title, c.slug, c.category].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)));
  }, [courses.items, search]);

  const seedFromDefaults = async () => {
    if (!window.confirm('Copy the 7 built-in courses (KS1–GCSE, 11+, SATs, Urdu) into Firestore as editable records?')) return;
    setSaving(true);
    try {
      let i = 0;
      for (const c of COURSES) {
        await setDoc(doc(db, 'courses', c.slug), {
          title: c.title,
          slug: c.slug,
          category: c.slug === '11plus' ? '11+' : c.slug === 'urdu' ? 'Urdu' : c.slug.toUpperCase(),
          description: c.description,
          fullDescription: c.fullDescription,
          syllabus: c.syllabus,
          duration: c.duration,
          timings: c.timings,
          hourlyFee: parseFloat((c.fees.match(/[\d.]+/) ?? ['0'])[0]),
          monthlyFee: parseFloat(c.pricingStart ?? '0'),
          icon: c.icon,
          seoContent: c.seoContent ?? '',
          programFocus: c.programFocus ?? '',
          sortOrder: i * 10,
          active: true,
          modes: ['centre', 'online'],
          createdAt: serverTimestamp(),
        });
        i++;
      }
      await logAudit('courses.seeded', 'courses', undefined, 'seeded 7 built-in courses');
      flashMsg('Built-in courses copied — edit them freely now.');
    } catch (err) {
      flashMsg(`Seed failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (c: Course | null) => {
    setEditing(c);
    setForm(
      c
        ? {
            title: c.title,
            slug: c.slug,
            category: c.category ?? 'Other',
            description: c.description,
            fullDescription: c.fullDescription ?? '',
            syllabus: (c.syllabus ?? []).join('\n'),
            duration: c.duration ?? '',
            timings: c.timings ?? '',
            hourlyFee: String(c.hourlyFee ?? ''),
            monthlyFee: String(c.monthlyFee ?? ''),
            icon: c.icon ?? 'BookOpen',
            seoContent: c.seoContent ?? '',
            programFocus: c.programFocus ?? '',
            sortOrder: c.sortOrder ?? 100,
            active: c.active !== false,
            modes: c.modes ?? ['centre'],
          }
        : emptyForm
    );
    setModalOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugify(form.slug || form.title);
    if (!slug) {
      flashMsg('A title or slug is required.');
      return;
    }
    setSaving(true);
    try {
      const data: Partial<Course> & { createdAt?: unknown } = {
        title: form.title.trim(),
        slug,
        category: form.category,
        description: form.description.trim(),
        fullDescription: form.fullDescription.trim(),
        syllabus: form.syllabus.split('\n').map((s) => s.trim()).filter(Boolean),
        duration: form.duration.trim(),
        timings: form.timings.trim(),
        hourlyFee: form.hourlyFee ? Number(form.hourlyFee) : undefined,
        monthlyFee: form.monthlyFee ? Number(form.monthlyFee) : undefined,
        icon: form.icon,
        seoContent: form.seoContent.trim(),
        programFocus: form.programFocus.trim(),
        sortOrder: Number(form.sortOrder) || 100,
        active: form.active,
        modes: form.modes,
      };
      await setDoc(doc(db, 'courses', slug), { ...data, createdAt: serverTimestamp() }, { merge: true });
      await logAudit(editing ? 'course.updated' : 'course.created', 'courses', slug, `${form.title}`);
      flashMsg(`${form.title} saved — live at /courses/${slug}`);
      setModalOpen(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c: Course) => {
    if (!window.confirm(`Delete “${c.title}”? The public site will fall back to the built-in course with this slug, if any.`)) return;
    try {
      await deleteDoc(doc(db, 'courses', c.id));
      await logAudit('course.deleted', 'courses', c.id, `deleted ${c.title}`);
      flashMsg('Course deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Courses & Curriculum CMS" subtitle="These records drive the public course explorer and detail pages.">
        <button onClick={seedFromDefaults} disabled={saving} className="bg-white border border-neutral-200 px-4 py-2.5 rounded-xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all">
          Seed built-in courses
        </button>
        <button onClick={() => openEdit(null)} className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20 flex items-center space-x-2">
          <Plus size={16} />
          <span>New Course</span>
        </button>
      </PageHeader>

      <Flash message={flash} />

      <DataTableCard>
        <div className="p-8 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative w-full max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses…"
              className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
          <p className="text-xs text-neutral-400 font-bold">
            {courses.items.length === 0
              ? 'No live records — the public site is using the built-in defaults.'
              : `${courses.items.length} live record(s) — the public site reads these.`}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <TableHead cols={['Course', 'Category', 'Fees', 'Modes', 'Status', 'Actions']} alignRight />
            <tbody className="divide-y divide-neutral-100">
              {courses.loading ? (
                <tr><td colSpan={6}><Loading /></td></tr>
              ) : courses.error ? (
                <tr><td colSpan={6} className="p-8"><ErrorPanel message={courses.error} /></td></tr>
              ) : filtered.length > 0 ? filtered.map((c) => (
                <tr key={c.id} className="hover:bg-neutral-50 transition-all">
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center space-x-4">
                      <div className="bg-primary/5 p-3 rounded-xl text-primary">
                        <BookOpen size={20} />
                      </div>
                      <div>
                        <p className="font-bold text-neutral-900">{c.title}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">/{c.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <span className="px-3 py-1 rounded-full bg-neutral-100 text-neutral-600 text-[10px] font-black uppercase tracking-widest">
                      {c.category ?? '—'}
                    </span>
                  </td>
                  <td className="px-6 md:px-8 py-6 text-sm font-bold text-neutral-700">
                    {c.hourlyFee ? <p>{fmtMoney(c.hourlyFee)}/hr</p> : null}
                    {c.monthlyFee ? <p className="text-neutral-400">{fmtMoney(c.monthlyFee)}/mo</p> : null}
                    {!c.hourlyFee && !c.monthlyFee && <span className="text-neutral-300">—</span>}
                  </td>
                  <td className="px-6 md:px-8 py-6 text-xs text-neutral-500 font-bold">
                    {(c.modes ?? []).join(' + ') || 'centre'}
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${c.active !== false ? 'bg-green-50 text-green-600' : 'bg-neutral-100 text-neutral-400'}`}>
                      {c.active !== false ? 'Live' : 'Hidden'}
                    </span>
                  </td>
                  <td className="px-6 md:px-8 py-6">
                    <div className="flex items-center justify-end gap-2">
                      <Link to={`/courses/${c.slug}`} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" title="View on site" aria-label={`View ${c.title}`}>
                        <ExternalLink size={18} />
                      </Link>
                      <button onClick={() => openEdit(c)} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label={`Edit ${c.title}`}>
                        <Pencil size={18} />
                      </button>
                      <button onClick={() => remove(c)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label={`Delete ${c.title}`}>
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      message="No courses in the database."
                      hint="Click “Seed built-in courses” to start from the current 7 courses, or create a new one."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DataTableCard>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit — ${editing.title}` : 'New Course'} subtitle="Published instantly to the public course pages." wide>
        <form onSubmit={save} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Course Title">
              <input required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value, slug: form.slug || slugify(e.target.value) })} className={inputCls} placeholder="e.g. KS2 Tuition" />
            </Field>
            <Field label="URL Slug">
              <input required maxLength={80} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className={inputCls} placeholder="ks2" />
            </Field>
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={selectCls}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Icon">
              <select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} className={selectCls}>
                {ICONS.map((i) => <option key={i}>{i}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Short Description (card / grid)">
            <input required maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} placeholder="One-line summary shown on course cards" />
          </Field>

          <Field label="Full Description (detail page)">
            <textarea rows={4} maxLength={2000} value={form.fullDescription} onChange={(e) => setForm({ ...form, fullDescription: e.target.value })} className={areaCls} placeholder="Longer paragraph for the course detail page" />
          </Field>

          <Field label="Syllabus (one topic per line)">
            <textarea rows={5} value={form.syllabus} onChange={(e) => setForm({ ...form, syllabus: e.target.value })} className={areaCls} placeholder={'Fractions\nReading Comprehension\n…'} />
          </Field>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Hourly Fee (£, optional)">
              <input type="number" min="0" step="0.5" value={form.hourlyFee} onChange={(e) => setForm({ ...form, hourlyFee: e.target.value })} className={inputCls} placeholder="15" />
            </Field>
            <Field label="Monthly Fee (£, optional)">
              <input type="number" min="0" step="1" value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} className={inputCls} placeholder="60" />
            </Field>
            <Field label="Duration">
              <input maxLength={60} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className={inputCls} placeholder="Ongoing / 6-12 months" />
            </Field>
            <Field label="Timings">
              <input maxLength={80} value={form.timings} onChange={(e) => setForm({ ...form, timings: e.target.value })} className={inputCls} placeholder="Mon-Fri: 4pm - 7pm" />
            </Field>
          </div>

          <Field label="Delivery modes">
            <div className="flex gap-3">
              {(['centre', 'online'] as SessionMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      modes: f.modes.includes(m) ? f.modes.filter((x) => x !== m) : [...f.modes, m],
                    }))
                  }
                  className={`px-6 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                    form.modes.includes(m) ? 'bg-primary text-white border-primary' : 'bg-neutral-50 text-neutral-600 border-neutral-100'
                  }`}
                >
                  {m === 'centre' ? 'At the centre' : 'Online'}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Program Focus (one line)">
              <input maxLength={120} value={form.programFocus} onChange={(e) => setForm({ ...form, programFocus: e.target.value })} className={inputCls} placeholder="Confidence, SATs preparation…" />
            </Field>
            <Field label="Directory order (lower first)">
              <input type="number" min={0} max={999} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className={inputCls} />
            </Field>
          </div>

          <Field label="SEO content (long-tail text for the course page)">
            <textarea rows={4} maxLength={4000} value={form.seoContent} onChange={(e) => setForm({ ...form, seoContent: e.target.value })} className={areaCls} placeholder="Keyword-rich paragraph about this course in Nottingham…" />
          </Field>

          <div className="flex items-center space-x-4">
            <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Visible on site" />
            <span className="text-sm font-bold text-neutral-700 flex items-center gap-2">
              {form.active ? <Eye size={15} /> : <EyeOff size={15} />} Visible on the public site
            </span>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : 'Save Course'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AdminCourses;
