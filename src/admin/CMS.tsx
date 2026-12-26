import React, { useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Pencil,
  Trash2,
  Globe,
  Star,
  HelpCircle,
  Eye,
  EyeOff,
  Search,
  Quote,
} from 'lucide-react';
import { collection, query, orderBy, doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../firebase';
import { logAudit } from '../lib/audit';
import {
  useLiveQuery,
  PageHeader,
  DataTableCard,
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
} from './ui';
import { Testimonial } from '../types';

// ============================================================
// Content CMS: dynamic pages, testimonials, FAQs.
// v1 managed "pages" that no public route ever rendered and
// nothing else; v2 also drives the live homepage and FAQ page.
// ============================================================

type Tab = 'pages' | 'testimonials' | 'faqs';

interface PageDoc {
  id: string;
  slug: string;
  title: string;
  content: string;
  seo?: { title: string; description: string; keywords: string };
  lastUpdated?: { seconds: number };
}

interface FaqDoc {
  id: string;
  question: string;
  answer: string;
  order?: number;
  active?: boolean;
}

const CMS: React.FC = () => {
  const [tab, setTab] = useState<Tab>('pages');
  const [flash, flashMsg] = useFlash();

  // ---------- pages ----------
  const [pageModal, setPageModal] = useState(false);
  const [editingPage, setEditingPage] = useState<PageDoc | null>(null);
  const [pageForm, setPageForm] = useState({ slug: '', title: '', content: '', seoTitle: '', seoDescription: '', seoKeywords: '' });
  const [pageSearch, setPageSearch] = useState('');

  const pages = useLiveQuery<PageDoc>(() => query(collection(db, 'pages'), orderBy('slug', 'asc')), []);

  const openPageModal = (p: PageDoc | null) => {
    setEditingPage(p);
    setPageForm(
      p
        ? {
            slug: p.slug,
            title: p.title,
            content: p.content ?? '',
            seoTitle: p.seo?.title ?? '',
            seoDescription: p.seo?.description ?? '',
            seoKeywords: p.seo?.keywords ?? '',
          }
        : { slug: '', title: '', content: '', seoTitle: '', seoDescription: '', seoKeywords: '' }
    );
    setPageModal(true);
  };

  const savePage = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = pageForm.slug.toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-');
    if (!slug) {
      flashMsg('A slug is required (used in the public URL /p/<slug>).');
      return;
    }
    try {
      await setDoc(doc(db, 'pages', slug), {
        slug,
        title: pageForm.title.trim(),
        content: pageForm.content,
        seo: {
          title: pageForm.seoTitle.trim(),
          description: pageForm.seoDescription.trim(),
          keywords: pageForm.seoKeywords.trim(),
        },
        lastUpdated: serverTimestamp(),
      });
      await logAudit('cms.page_saved', 'pages', slug, pageForm.title);
      flashMsg(`Page saved — live at /p/${slug}`);
      setPageModal(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    }
  };

  const filteredPages = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    if (!q) return pages.items;
    return pages.items.filter((p) => [p.title, p.slug].some((v) => String(v).toLowerCase().includes(q)));
  }, [pages.items, pageSearch]);

  // ---------- testimonials ----------
  const [tModal, setTModal] = useState(false);
  const [editingT, setEditingT] = useState<Testimonial | null>(null);
  const [tForm, setTForm] = useState({ name: '', role: '', content: '', rating: 5, approved: true, order: 100 });

  const testimonials = useLiveQuery<Testimonial>(
    () => query(collection(db, 'testimonials'), orderBy('order', 'asc')),
    []
  );

  const openTModal = (t: Testimonial | null) => {
    setEditingT(t);
    setTForm(
      t
        ? { name: t.name, role: t.role, content: t.content, rating: t.rating, approved: t.approved !== false, order: t.order ?? 100 }
        : { name: '', role: 'Parent', content: '', rating: 5, approved: true, order: 100 }
    );
    setTModal(true);
  };

  const saveTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const id = editingT?.id ?? `t-${Date.now().toString(36)}`;
      await setDoc(doc(db, 'testimonials', id), {
        name: tForm.name.trim(),
        role: tForm.role.trim(),
        content: tForm.content.trim(),
        rating: Number(tForm.rating) || 5,
        approved: tForm.approved,
        order: Number(tForm.order) || 100,
        createdAt: serverTimestamp(),
      });
      await logAudit('cms.testimonial_saved', 'testimonials', id, tForm.name);
      flashMsg('Testimonial saved — shown on the homepage once approved');
      setTModal(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    }
  };

  // ---------- faqs ----------
  const [fModal, setFModal] = useState(false);
  const [editingF, setEditingF] = useState<FaqDoc | null>(null);
  const [fForm, setFForm] = useState({ question: '', answer: '', order: 100, active: true });

  const faqs = useLiveQuery<FaqDoc>(() => query(collection(db, 'faqs'), orderBy('order', 'asc')), []);

  const openFModal = (f: FaqDoc | null) => {
    setEditingF(f);
    setFForm(
      f
        ? { question: f.question, answer: f.answer, order: f.order ?? 100, active: f.active !== false }
        : { question: '', answer: '', order: 100, active: true }
    );
    setFModal(true);
  };

  const saveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const id = editingF?.id ?? `faq-${Date.now().toString(36)}`;
      await setDoc(doc(db, 'faqs', id), {
        question: fForm.question.trim(),
        answer: fForm.answer.trim(),
        order: Number(fForm.order) || 100,
        active: fForm.active,
        createdAt: serverTimestamp(),
      });
      await logAudit('cms.faq_saved', 'faqs', id, fForm.question.slice(0, 40));
      flashMsg('FAQ saved');
      setFModal(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    }
  };

  const deleteDoc_ = async (coll: 'pages' | 'testimonials' | 'faqs', id: string, label: string) => {
    if (!window.confirm(`Delete “${label}”?`)) return;
    try {
      await deleteDoc(doc(db, coll, id));
      await logAudit(`cms.${coll}_deleted`, coll, id, label);
      flashMsg('Deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Content & Website CMS" subtitle="Dynamic pages, homepage testimonials and FAQs — editable without a deploy." />

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1 w-fit">
        {([
          { key: 'pages', label: 'Pages', icon: FileText },
          { key: 'testimonials', label: 'Testimonials', icon: Star },
          { key: 'faqs', label: 'FAQs', icon: HelpCircle },
        ] as const).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              tab === t.key ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      {/* ---------- PAGES ---------- */}
      {tab === 'pages' && (
        <DataTableCard>
          <div className="p-8 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative w-full max-w-md">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
              <input
                type="search"
                value={pageSearch}
                onChange={(e) => setPageSearch(e.target.value)}
                placeholder="Filter pages…"
                className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
              />
            </div>
            <button onClick={() => openPageModal(null)} className="btn-primary px-6 py-3 text-sm font-bold flex items-center space-x-2">
              <Plus size={18} />
              <span>Create New Page</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-neutral-50">
                  {['Page Title', 'Public URL', 'Last Updated', 'Actions'].map((h, i) => (
                    <th key={h} className={`px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest ${i === 3 ? 'text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {pages.loading ? (
                  <tr><td colSpan={4}><Loading /></td></tr>
                ) : filteredPages.length > 0 ? filteredPages.map((p) => (
                  <tr key={p.id} className="hover:bg-neutral-50 transition-all">
                    <td className="px-8 py-6">
                      <div className="flex items-center space-x-4">
                        <div className="bg-primary/5 p-3 rounded-xl text-primary"><FileText size={20} /></div>
                        <p className="font-bold text-neutral-900">{p.title}</p>
                      </div>
                    </td>
                    <td className="px-8 py-6">
                      <Link to={`/p/${p.slug}`} className="flex items-center space-x-2 text-primary font-bold text-sm hover:underline">
                        <Globe size={14} />
                        <span>/p/{p.slug}</span>
                      </Link>
                    </td>
                    <td className="px-8 py-6 text-sm text-neutral-500 font-medium">
                      {p.lastUpdated ? new Date(p.lastUpdated.seconds * 1000).toLocaleDateString('en-GB') : '—'}
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex items-center justify-end space-x-2">
                        <Link to={`/p/${p.slug}`} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label="View page">
                          <Globe size={18} />
                        </Link>
                        <button onClick={() => openPageModal(p)} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label="Edit page">
                          <Pencil size={18} />
                        </button>
                        <button onClick={() => deleteDoc_('pages', p.id, p.title)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label="Delete page">
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState message="No dynamic pages yet." hint="Pages created here are rendered live at /p/<slug> with their own SEO meta." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </DataTableCard>
      )}

      {/* ---------- TESTIMONIALS ---------- */}
      {tab === 'testimonials' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button onClick={() => openTModal(null)} className="btn-primary px-6 py-3 text-sm font-bold flex items-center space-x-2">
              <Plus size={18} />
              <span>Add Testimonial</span>
            </button>
          </div>
          {testimonials.loading ? (
            <Loading />
          ) : testimonials.error ? (
            <ErrorPanel message={testimonials.error} />
          ) : testimonials.items.length === 0 ? (
            <DataTableCard>
              <EmptyState message="No testimonials yet." hint="Approved testimonials appear on the homepage (replacing the built-in samples)." />
            </DataTableCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {testimonials.items.map((t) => (
                <div key={t.id} className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8">
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="bg-secondary/10 p-3 rounded-2xl text-secondary"><Quote size={18} /></div>
                      <div>
                        <p className="font-black text-neutral-900">{t.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{t.role}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Star key={i} size={13} className={i <= t.rating ? 'text-brand-yellow fill-brand-yellow' : 'text-neutral-200'} />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-neutral-600 leading-relaxed mb-6">“{t.content}”</p>
                  <div className="flex items-center justify-between pt-4 border-t border-neutral-100">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1 ${t.approved !== false ? 'bg-green-50 text-green-600' : 'bg-neutral-100 text-neutral-400'}`}>
                      {t.approved !== false ? <><Eye size={11} /> Live</> : <><EyeOff size={11} /> Hidden</>}
                    </span>
                    <div className="flex items-center gap-2">
                      <button onClick={() => openTModal(t)} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label="Edit testimonial">
                        <Pencil size={18} />
                      </button>
                      <button onClick={() => deleteDoc_('testimonials', t.id, t.name)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label="Delete testimonial">
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------- FAQS ---------- */}
      {tab === 'faqs' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button onClick={() => openFModal(null)} className="btn-primary px-6 py-3 text-sm font-bold flex items-center space-x-2">
              <Plus size={18} />
              <span>Add FAQ</span>
            </button>
          </div>
          {faqs.loading ? (
            <Loading />
          ) : faqs.error ? (
            <ErrorPanel message={faqs.error} />
          ) : faqs.items.length === 0 ? (
            <DataTableCard>
              <EmptyState message="No FAQs yet." hint="FAQs created here replace the built-in list on the public FAQ page (built-ins stay as fallback)." />
            </DataTableCard>
          ) : (
            <DataTableCard>
              <div className="divide-y divide-neutral-100">
                {faqs.items.map((f) => (
                  <div key={f.id} className="p-8 flex items-start justify-between gap-6">
                    <div className="min-w-0">
                      <p className="font-black text-neutral-900 mb-2">{f.question}</p>
                      <p className="text-sm text-neutral-600 leading-relaxed line-clamp-2">{f.answer}</p>
                    </div>
                    <div className="flex flex-col items-end gap-3 shrink-0">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1 ${f.active !== false ? 'bg-green-50 text-green-600' : 'bg-neutral-100 text-neutral-400'}`}>
                        {f.active !== false ? <><Eye size={11} /> Live</> : <><EyeOff size={11} /> Hidden</>}
                      </span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => openFModal(f)} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label="Edit FAQ">
                          <Pencil size={18} />
                        </button>
                        <button onClick={() => deleteDoc_('faqs', f.id, f.question.slice(0, 30))} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label="Delete FAQ">
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </DataTableCard>
          )}
        </div>
      )}

      {/* ---------- Modals ---------- */}
      <Modal open={pageModal} onClose={() => setPageModal(false)} title={editingPage ? 'Edit Page' : 'Create New Page'} subtitle="Markdown content, rendered live at /p/<slug>." wide>
        <form onSubmit={savePage} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Page Title">
              <input required maxLength={150} value={pageForm.title} onChange={(e) => setPageForm({ ...pageForm, title: e.target.value, slug: pageForm.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-') })} className={inputCls} placeholder="e.g. Term Dates 2026" />
            </Field>
            <Field label="URL Slug">
              <div className="relative">
                <Globe className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                <input required maxLength={100} value={pageForm.slug} onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value })} className={`${inputCls} pl-12`} placeholder="term-dates-2026" />
              </div>
            </Field>
          </div>
          <Field label="Page Content (Markdown)">
            <textarea required rows={10} value={pageForm.content} onChange={(e) => setPageForm({ ...pageForm, content: e.target.value })} className={`${areaCls} font-mono`} placeholder="# Term dates…&#10;&#10;Spring term starts…" />
          </Field>
          <div className="bg-neutral-50 p-8 rounded-[2.5rem] border border-neutral-100 space-y-6">
            <h3 className="font-black uppercase tracking-widest text-xs text-primary">SEO & Meta Settings</h3>
            <Field label="Meta Title">
              <input value={pageForm.seoTitle} onChange={(e) => setPageForm({ ...pageForm, seoTitle: e.target.value })} className={`${inputCls} bg-white border border-neutral-200`} placeholder="Title for search engines" />
            </Field>
            <Field label="Meta Description">
              <textarea rows={2} value={pageForm.seoDescription} onChange={(e) => setPageForm({ ...pageForm, seoDescription: e.target.value })} className={`${areaCls} bg-white border border-neutral-200`} placeholder="Description shown in search results" />
            </Field>
            <Field label="Keywords">
              <input value={pageForm.seoKeywords} onChange={(e) => setPageForm({ ...pageForm, seoKeywords: e.target.value })} className={`${inputCls} bg-white border border-neutral-200`} placeholder="tuition, nottingham…" />
            </Field>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setPageModal(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">Cancel</button>
            <button type="submit" className="btn-primary px-8 py-3 text-sm">Save Page</button>
          </div>
        </form>
      </Modal>

      <Modal open={tModal} onClose={() => setTModal(false)} title={editingT ? 'Edit Testimonial' : 'Add Testimonial'} subtitle="Shown on the homepage when approved.">
        <form onSubmit={saveTestimonial} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Name">
              <input required maxLength={100} value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} className={inputCls} placeholder="Parent's name" />
            </Field>
            <Field label="Role">
              <input required maxLength={100} value={tForm.role} onChange={(e) => setTForm({ ...tForm, role: e.target.value })} className={inputCls} placeholder="Parent / GCSE Student" />
            </Field>
          </div>
          <Field label="Quote">
            <textarea required rows={4} maxLength={1000} value={tForm.content} onChange={(e) => setTForm({ ...tForm, content: e.target.value })} className={areaCls} placeholder="What they said…" />
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Rating (1-5)">
              <input type="number" min={1} max={5} value={tForm.rating} onChange={(e) => setTForm({ ...tForm, rating: Number(e.target.value) })} className={inputCls} />
            </Field>
            <Field label="Order (lower first)">
              <input type="number" min={0} value={tForm.order} onChange={(e) => setTForm({ ...tForm, order: Number(e.target.value) })} className={inputCls} />
            </Field>
          </div>
          <div className="flex items-center space-x-4">
            <Toggle checked={tForm.approved} onChange={(v) => setTForm({ ...tForm, approved: v })} label="Approved" />
            <span className="text-sm font-bold text-neutral-700">Approved (visible on homepage)</span>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setTModal(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">Cancel</button>
            <button type="submit" className="btn-primary px-8 py-3 text-sm">Save Testimonial</button>
          </div>
        </form>
      </Modal>

      <Modal open={fModal} onClose={() => setFModal(false)} title={editingF ? 'Edit FAQ' : 'Add FAQ'} subtitle="Appears on the public FAQ page when active.">
        <form onSubmit={saveFaq} className="space-y-6">
          <Field label="Question">
            <input required maxLength={300} value={fForm.question} onChange={(e) => setFForm({ ...fForm, question: e.target.value })} className={inputCls} placeholder="e.g. Do you offer online tuition?" />
          </Field>
          <Field label="Answer">
            <textarea required rows={5} maxLength={3000} value={fForm.answer} onChange={(e) => setFForm({ ...fForm, answer: e.target.value })} className={areaCls} placeholder="Full answer shown when expanded…" />
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Order (lower first)">
              <input type="number" min={0} value={fForm.order} onChange={(e) => setFForm({ ...fForm, order: Number(e.target.value) })} className={inputCls} />
            </Field>
            <div className="flex items-end space-x-4 pb-3">
              <Toggle checked={fForm.active} onChange={(v) => setFForm({ ...fForm, active: v })} label="Active" />
              <span className="text-sm font-bold text-neutral-700">Active</span>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setFModal(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">Cancel</button>
            <button type="submit" className="btn-primary px-8 py-3 text-sm">Save FAQ</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default CMS;
