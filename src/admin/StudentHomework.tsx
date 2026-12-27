import React, { useMemo, useState } from 'react';
import {
  Clock,
  Send,
  Link as LinkIcon,
  Loader2,
  CheckCircle2,
  MessageSquare,
} from 'lucide-react';
import { collection, query, orderBy, where, addDoc, Timestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { fmtDate, fmtDateTime } from '../lib/format';
import {
  useLiveQuery,
  StatusBadge,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Field,
  inputCls,
  areaCls,
} from './ui';
import { Homework, HomeworkStatus, KEY_STAGE_LABELS } from '../types';

const FILTERS: Array<'all' | HomeworkStatus> = ['all', 'pending', 'submitted', 'checked', 'late'];

const StudentHomework: React.FC = () => {
  const [flash, flashMsg] = useFlash();
  const [filter, setFilter] = useState<'all' | HomeworkStatus>('all');
  const [submitFor, setSubmitFor] = useState<Homework | null>(null);
  const [notes, setNotes] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const uid = auth.currentUser?.uid ?? '';

  // Homework visible to this student: everything ('all' audience) plus
  // anything explicitly assigned to them.
  const allHomework = useLiveQuery<Homework>(
    () => query(collection(db, 'homework'), orderBy('dueDate', 'asc')),
    []
  );
  const mySubmissions = useLiveQuery<{ id: string; homeworkId: string; status: HomeworkStatus; marks?: number | null; feedback?: string; submittedAt?: { seconds: number } | null }>(
    () => query(collection(db, 'homework_submissions'), where('studentId', '==', uid)),
    [uid]
  );

  const rows = useMemo(() => {
    return allHomework.items
      .filter((h) => h.audience === 'all' || (h.studentIds ?? []).includes(uid))
      .map((h) => {
        const submission = mySubmissions.items.find((s) => s.homeworkId === h.id);
        let status: HomeworkStatus = submission?.status ?? 'pending';
        if (!submission && h.dueDate.seconds * 1000 < Date.now()) status = 'late';
        if (submission && submission.submittedAt && submission.submittedAt.seconds * 1000 > h.dueDate.seconds * 1000 && submission.status === 'submitted') {
          status = 'late';
        }
        return { homework: h, submission, status };
      })
      .filter((r) => (filter === 'all' ? true : r.status === filter));
  }, [allHomework.items, mySubmissions.items, uid, filter]);

  const openSubmit = (h: Homework) => {
    setSubmitFor(h);
    setNotes('');
    setFileUrl('');
  };

  const submitWork = async () => {
    if (!submitFor) return;
    if (!notes.trim() && !fileUrl.trim()) {
      flashMsg('Add your notes or a link to your work first');
      return;
    }
    setSaving(true);
    try {
      const now = Date.now();
      await addDoc(collection(db, 'homework_submissions'), {
        homeworkId: submitFor.id,
        homeworkTitle: submitFor.title,
        studentId: uid,
        studentName: auth.currentUser?.displayName || auth.currentUser?.email || 'Student',
        notes: notes.trim(),
        fileUrl: fileUrl.trim(),
        status: now > submitFor.dueDate.seconds * 1000 ? 'late' : 'submitted',
        submittedAt: Timestamp.fromMillis(now),
        marks: null,
        maxMarks: 100,
        feedback: '',
      });
      setSubmitFor(null);
      flashMsg('Homework submitted');
    } catch (err) {
      flashMsg(`Could not submit: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">My Homework</h1>
          <p className="text-neutral-500 font-medium">Tasks assigned by your tutors — submit your work and see marks & feedback.</p>
        </div>
      </div>

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center flex-wrap gap-1 w-fit">
        {FILTERS.map((f) => (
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
        <span className="px-4 text-xs font-bold text-neutral-300">{rows.length}</span>
      </div>

      {allHomework.loading ? (
        <Loading />
      ) : allHomework.error ? (
        <ErrorPanel message={allHomework.error} />
      ) : rows.length > 0 ? (
        <div className="grid grid-cols-1 gap-5">
          {rows.map(({ homework: h, submission, status }) => (
            <div key={h.id} className="bg-white p-6 md:p-8 rounded-[2rem] border border-neutral-100 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">{h.subject}</span>
                    <span className="px-3 py-1 bg-neutral-100 text-neutral-500 text-[10px] font-black uppercase tracking-widest rounded-full">{KEY_STAGE_LABELS[h.keyStage] ?? h.keyStage}</span>
                    <StatusBadge status={status} />
                  </div>
                  <h3 className="font-black text-neutral-900 text-lg mb-1">{h.title}</h3>
                  <p className="text-sm text-neutral-500 font-medium leading-relaxed max-w-2xl">{h.description}</p>
                  <p className="text-xs text-neutral-400 font-bold mt-2 flex items-center gap-1.5">
                    <Clock size={13} /> Due {fmtDateTime(h.dueDate)}
                    {h.attachmentUrl && (
                      <a href={h.attachmentUrl} target="_blank" rel="noopener noreferrer" className="ml-3 text-primary hover:underline inline-flex items-center gap-1">
                        <LinkIcon size={13} /> attachment
                      </a>
                    )}
                  </p>
                </div>
                <div className="shrink-0">
                  {!submission || submission.status === 'pending' ? (
                    <button
                      onClick={() => openSubmit(h)}
                      className="btn-primary px-6 py-3 text-sm font-bold shadow-lg shadow-primary/20 flex items-center gap-2"
                    >
                      <Send size={16} />
                      {status === 'late' ? 'Submit (late)' : 'Submit Work'}
                    </button>
                  ) : (
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Submitted</p>
                      <p className="text-sm font-bold text-neutral-700">{fmtDate(submission.submittedAt)}</p>
                    </div>
                  )}
                </div>
              </div>

              {submission && (submission.marks != null || submission.feedback) && (
                <div className="mt-5 pt-5 border-t border-neutral-100 grid grid-cols-1 md:grid-cols-3 gap-4">
                  {submission.marks != null && (
                    <div className="bg-purple-50 rounded-2xl p-4 text-center">
                      <p className="text-[10px] font-black uppercase tracking-widest text-purple-400 mb-1">Mark</p>
                      <p className="text-2xl font-black text-purple-600">{submission.marks}<span className="text-sm text-purple-300">/100</span></p>
                    </div>
                  )}
                  {submission.feedback && (
                    <div className="md:col-span-2 bg-blue-50/60 rounded-2xl p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-blue-400 mb-1 flex items-center gap-1">
                        <MessageSquare size={12} /> Tutor feedback
                      </p>
                      <p className="text-sm text-neutral-700 font-medium leading-relaxed">{submission.feedback}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-[3rem] border border-neutral-100">
          <EmptyState message={filter === 'all' ? 'No homework assigned yet.' : `No ${filter} homework right now.`} hint="New tasks from your tutors will appear here." />
        </div>
      )}

      {/* ---- Submit modal ---- */}
      {submitFor && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-neutral-900/60 backdrop-blur-sm" onClick={() => setSubmitFor(null)} aria-hidden />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Submit ${submitFor.title}`}
            className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[3rem] shadow-2xl relative z-10"
          >
            <div className="p-8 md:p-10">
              <h2 className="text-2xl font-black text-neutral-900 tracking-tight mb-1">{submitFor.title}</h2>
              <p className="text-neutral-500 font-medium text-sm mb-8">
                {submitFor.subject} · due {fmtDateTime(submitFor.dueDate)}
                {Date.now() > submitFor.dueDate.seconds * 1000 && <span className="text-orange-500 font-bold"> · past due, will be marked late</span>}
              </p>
              <div className="space-y-6">
                <Field label="Your notes / answers">
                  <textarea
                    rows={5}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={areaCls}
                    placeholder="Type your answers or explain what you did…"
                  />
                </Field>
                <Field label="Link to your file (optional)">
                  <input
                    type="url"
                    value={fileUrl}
                    onChange={(e) => setFileUrl(e.target.value)}
                    className={inputCls}
                    placeholder="https://… (Google Docs, Drive, PDF…)"
                  />
                </Field>
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100">
                  <button onClick={() => setSubmitFor(null)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
                    Cancel
                  </button>
                  <button onClick={submitWork} disabled={saving} className="btn-primary px-8 py-3 text-sm flex items-center gap-2">
                    {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    Submit Homework
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentHomework;
