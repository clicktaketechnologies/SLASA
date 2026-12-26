import React from 'react';
import { Link } from 'react-router-dom';
import { Home, BookOpen, ClipboardList } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';

const NotFound: React.FC = () => {
  usePageMeta({
    title: 'Page Not Found — Slasa Academy',
    description: 'The page you were looking for does not exist.',
  });
  return (
    <div className="pt-32 pb-24 px-4">
      <div className="max-w-xl mx-auto text-center">
        <p className="text-8xl font-black text-primary/10 mb-2">404</p>
        <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-4">This page took a wrong turn</h1>
        <p className="text-neutral-500 mb-10 leading-relaxed">
          The link may be out of date. Here are some places parents usually look for:
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link to="/" className="btn-secondary flex items-center gap-2"><Home size={18} /> Homepage</Link>
          <Link to="/courses" className="btn-outline flex items-center gap-2"><BookOpen size={18} /> Courses</Link>
          <Link to="/book-assessment" className="btn-primary flex items-center gap-2"><ClipboardList size={18} /> Free Assessment</Link>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
