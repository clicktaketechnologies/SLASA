import React, { useMemo, useState } from 'react';
import {
  LibraryBig,
  Plus,
  FileText,
  Video,
  Link as LinkIcon,
  Trash2,
  Loader2,
  Search,
  ExternalLink,
} from 'lucide-react';
import { collection, query, orderBy, doc, addDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { fmtDate } from '../lib/format';
import {
  useLiveQuery,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Field,
  inputCls,
  areaCls,
  SUBJECTS,
} from './ui';
import { MaterialType, StudyMaterial, KEY_STAGES, KEY_STAGE_LABELS, KeyStage } from '../types';

/** Embed a YouTube/Vimeo URL, or return null when it is just a plain link. */
const videoEmbedUrl = (url: string): string | null => {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
};

const StudyMaterials: React.FC = () => {
  const { user, role } = useAuth();
  const canManage = role === 'super_admin' || role === 'admin' || role === 'staff' || role === 'teacher';
  const [flash, flashMsg] = useFlash();
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<StudyMaterial | null>(null);

  const materials = useLiveQuery<StudyMaterial>(
    () => query(collection(db, 'study_materials'), orderBy('createdAt', 'desc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.items.filter((m) => {
      if (subjectFilter !== 'all' && m.subject !== subjectFilter) return false;
      if (!q) return true;
      return [m.title, m.description, m.subject].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [materials.items, search, subjectFilter]);

  const emptyForm = {
    title: '',
    description: '',
    subject: 'Maths',
    keyStage: 'KS3' as KeyStage,
    type: 'pdf' as MaterialType,
    url: '',
  };
  const [form, setForm] = useState(emptyForm);

  const addMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addDoc(collection(db, 'study_materials'), {
        ...form,
        uploadedBy: user?.uid ?? '',
        uploadedByName: user?.displayName || user?.email || 'Staff',
        createdAt: serverTimestamp(),
      });
      setForm(emptyForm);
      setAddOpen(false);
      flashMsg('Material added to the library');
    } catch (err) {
      flashMsg(`Could not save: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const removeMaterial = async (m: StudyMaterial) => {
    if (!window.confirm(`Remove "${m.title}" from the library?`)) return;
    try {
      await deleteDoc(doc(db, 'study_materials', m.id));
      flashMsg('Material removed');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const typeIcon = (t: MaterialType, size = 22) =>
    t === 'pdf' ? <FileText size={size} /> : t === 'video' ? <Video size={size} /> : <LinkIcon size={size} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">Study Materials</h1>
          <p className="text-neutral-500 font-medium">
            {canManage ? 'Share PDFs, videos and links with your students.' : 'Worksheets, videos and links shared by your tutors.'}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setAddOpen(true)}
            className="btn-primary px-6 py-3 text-sm font-bold shadow-lg shadow-primary/20 flex items-center space-x-2 w-fit"
          >
            <Plus size={18} />
            <span>Add Material</span>
          </button>
        )}
      </div>

      <Flash message={flash} />

      <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search the library…"
            className="w-full bg-white border border-neutral-200 rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {['all', ...SUBJECTS].map((s) => (
            <button
              key={s}
              onClick={() => setSubjectFilter(s)}
              className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                subjectFilter === s ? 'bg-primary text-white shadow-md' : 'bg-white border border-neutral-200 text-neutral-400 hover:text-neutral-600'
              }`}
            >
              {s === 'all' ? 'All' : s}
            </button>
          ))}
        </div>
      </div>

      {materials.loading ? (
        <Loading />
      ) : materials.error ? (
        <ErrorPanel message={materials.error} />
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filtered.map((m) => (
            <div key={m.id} className="bg-white p-6 md:p-8 rounded-[2.5rem] border border-neutral-100 shadow-sm flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className={`p-3.5 rounded-2xl ${m.type === 'pdf' ? 'bg-red-50 text-red-500' : m.type === 'video' ? 'bg-purple-50 text-purple-500' : 'bg-blue-50 text-blue-500'}`}>
                  {typeIcon(m.type)}
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-neutral-100 text-neutral-500 text-[10px] font-black uppercase tracking-widest rounded-full">
                    {KEY_STAGE_LABELS[m.keyStage] ?? m.keyStage}
                  </span>
                  {canManage && (
                    <button
                      onClick={() => removeMaterial(m)}
                      className="p-2 text-neutral-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                      title="Remove material"
                      aria-label={`Remove ${m.title}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
              <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full w-fit mb-2">{m.subject}</span>
              <h3 className="font-black text-neutral-900 text-lg leading-snug mb-2">{m.title}</h3>
              {m.description && <p className="text-sm text-neutral-500 font-medium leading-relaxed line-clamp-2 mb-4">{m.description}</p>}
              <div className="mt-auto pt-4 flex items-center justify-between border-t border-neutral-100">
                <span className="text-[10px] font-bold text-neutral-300 uppercase tracking-widest">by {m.uploadedByName || 'Staff'} · {fmtDate(m.createdAt)}</span>
                <button
                  onClick={() => (m.type === 'video' || m.type === 'pdf' ? setPreview(m) : window.open(m.url, '_blank', 'noopener,noreferrer'))}
                  className="text-xs font-black text-primary hover:underline inline-flex items-center gap-1"
                >
                  {m.type === 'link' ? <><ExternalLink size={13} /> open</> : <>view</>}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-[3rem] border border-neutral-100">
          <EmptyState
            message="The library is empty."
            hint={canManage ? 'Add your first PDF worksheet, video or link.' : 'Your tutors will share materials here soon.'}
          />
        </div>
      )}

      {/* ---- viewer modal (PDF / video embed) ---- */}
      <Modal
        open={!!preview}
        onClose={() => setPreview(null)}
        wide
        title={preview?.title ?? ''}
        subtitle={preview ? `${preview.subject} · ${KEY_STAGE_LABELS[preview.keyStage] ?? preview.keyStage}` : ''}
      >
        {preview && (
          <div className="space-y-4">
            {preview.type === 'video' ? (
              <div className="aspect-video w-full bg-neutral-900 rounded-3xl overflow-hidden">
                {videoEmbedUrl(preview.url) ? (
                  <iframe
                    src={videoEmbedUrl(preview.url) as string}
                    title={preview.title}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <a href={preview.url} target="_blank" rel="noopener noreferrer" className="btn-primary px-8 py-3 text-sm">
                      Open Video
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <object data={preview.url} type="application/pdf" className="w-full h-[70vh] rounded-3xl bg-neutral-100">
                <div className="p-10 text-center">
                  <p className="text-sm font-bold text-neutral-500 mb-4">This PDF can’t be previewed inline.</p>
                  <a href={preview.url} target="_blank" rel="noopener noreferrer" className="btn-primary px-8 py-3 text-sm inline-flex items-center gap-2">
                    <ExternalLink size={15} /> Open PDF
                  </a>
                </div>
              </object>
            )}
            {preview.description && <p className="text-sm text-neutral-500 font-medium leading-relaxed">{preview.description}</p>}
          </div>
        )}
      </Modal>

      {/* ---- add modal ---- */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Study Material" subtitle="A PDF worksheet, a video link or any web link for your students.">
        <form onSubmit={addMaterial} className="space-y-6">
          <Field label="Title">
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. GCSE algebra practice set 2" />
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Subject">
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={inputCls}>
                {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Key stage">
              <select value={form.keyStage} onChange={(e) => setForm({ ...form, keyStage: e.target.value as KeyStage })} className={inputCls}>
                {KEY_STAGES.map((k) => <option key={k} value={k}>{KEY_STAGE_LABELS[k]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Type">
            <div className="flex flex-wrap gap-2">
              {(['pdf', 'video', 'link'] as MaterialType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, type: t })}
                  className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                    form.type === t ? 'bg-primary text-white' : 'bg-neutral-100 text-neutral-400'
                  }`}
                >
                  {typeIcon(t, 14)} {t}
                </button>
              ))}
            </div>
          </Field>
          <Field label="URL">
            <input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className={inputCls} placeholder="https://… (Drive PDF, YouTube, …)" />
          </Field>
          <Field label="Description (optional)">
            <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={areaCls} placeholder="What is this material for?" />
          </Field>
          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-100">
            <button type="button" onClick={() => setAddOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm flex items-center gap-2">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Add to Library
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StudyMaterials;
