import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { db } from '../firebase';
import { Loader2, AlertCircle } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';

/**
 * Public renderer for CMS-managed pages (/p/<slug>).
 * v1 created "pages" in the admin panel that no route ever displayed —
 * this closes that loop.
 */
const DynamicPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<{
    title: string;
    content: string;
    seo?: { title?: string; description?: string };
    lastUpdated?: { seconds: number };
  } | null>(null);
  const [notFound, setNotFound] = useState(false);

  usePageMeta({
    title: page?.seo?.title || page?.title || 'Slasa Academy',
    description: page?.seo?.description || 'Slasa Academy — Ofsted-registered tuition in Nottingham.',
    canonicalPath: slug ? `/p/${slug}` : undefined,
  });

  useEffect(() => {
    if (!slug) return;
    setNotFound(false);
    const unsub = onSnapshot(
      doc(db, 'pages', slug),
      (snap) => {
        if (snap.exists()) {
          setPage(snap.data() as typeof page);
        } else {
          setPage(null);
          setNotFound(true);
        }
      },
      () => setNotFound(true)
    );
    return () => unsub();
  }, [slug]);

  if (notFound) {
    return (
      <div className="pt-32 pb-24 px-4 max-w-2xl mx-auto text-center">
        <AlertCircle size={44} className="mx-auto text-neutral-300 mb-6" />
        <h1 className="text-3xl font-black text-neutral-900 mb-4">Page not found</h1>
        <p className="text-neutral-500 mb-8">This page hasn't been published yet, or the link is out of date.</p>
        <Link to="/" className="btn-secondary">Back to Homepage</Link>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="pt-40 pb-40 flex items-center justify-center">
        <Loader2 className="animate-spin text-primary" size={32} />
      </div>
    );
  }

  return (
    <div className="pt-24 pb-20">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <article className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-8 md:p-14">
          <h1 className="text-3xl md:text-4xl font-black text-neutral-900 tracking-tight mb-8">{page.title}</h1>
          <div className="prose-slasa">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{page.content || ''}</ReactMarkdown>
          </div>
          {page.lastUpdated && (
            <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest mt-10 pt-6 border-t border-neutral-100">
              Last updated {new Date(page.lastUpdated.seconds * 1000).toLocaleDateString('en-GB')}
            </p>
          )}
        </article>
      </div>
    </div>
  );
};

export default DynamicPage;
