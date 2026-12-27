import React, { useMemo, useState } from 'react';
import {
  NotebookPen,
  Plus,
  Search,
  Trash2,
  Users,
  HelpCircle,
  MessageSquareReply,
  Link as LinkIcon,
  Clock,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { collection, query, orderBy, where, doc, addDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { fmtDate, fmtDateTime } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  StatCard,
  DataTableCard,
  TableHead,
  StatusBadge,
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
import { Homework, HomeworkSubmission, HomeworkStatus, KEY_STAGES, KEY_STAGE_LABELS, KeyStage, StudentRecord, DoubtThread } from '../types';

const HOMEWORK_STATUSES: HomeworkStatus[] = ['pending', 'submitted', 'checked', 'late'];

/** Local "now + n days" helper for the due-date default. */
const defaultDue = (): string => {
  const d = new Date(Date.now() + 3 * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T16:00`;
};

const HomeworkManager: React.FC = () => {
  const { user } = useAuth();
  const [flash, flashMsg] = useFlash();
  const [tab, setTab] = useState<'homework' | 'doubts'>('homework');

  // ---- homework list ----
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | KeyStage>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewing, setViewing] = useState<Homework | null>(null);
  const [saving, setSaving] = useState(false);

  const homework = useLiveQuery<Homework>(
    () => query(collection(db, 'homework'), orderBy('createdAt', 'desc')),
    []
  );
  const students = useLiveQuery<StudentRecord>(
    () => query(collection(db, 'students'), orderBy('createdAt', 'desc')),
    []
  );
  const doubts = useLiveQuery<DoubtThread>(
    () => query(collection(db, 'doubt_threads'), orderBy('createdAt', 'desc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return homework.items.filter((h) => {
      if (stageFilter !== 'all' && h.keyStage !== stageFilter) return false;
      if (!q) return true;
      return [h.title, h.subject, h.description].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [homework.items, search, stageFilter]);

  const openDoubts = doubts.items.filter((d) => !d.answer).length;

  // ---- create form ----
  const [form, setForm] = useState({
    title: '',
    subject: 'Maths',
    keyStage: 'KS3' as KeyStage,
    dueDate: defaultDue(),
    attachmentUrl: '',
    description: '',
    audience: 'all' as 'all' | 'selected',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const createHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addDoc(collection(db, 'homework'), {
        title: form.title,
        description: form.description,
        subject: form.subject,
        keyStage: form.keyStage,
        attachmentUrl: form.attachmentUrl || '',
        dueDate: Timestamp.fromDate(new Date(form.dueDate)),
        audience: form.audience,
        studentIds: form.audience === 'selected' ? selectedIds : [],
        createdBy: user?.uid ?? '',
        createdByName: user?.displayName || user?.email || 'Staff',
        createdAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setForm({ title: '', subject: 'Maths', keyStage: 'KS3', dueDate: defaultDue(), attachmentUrl: '', description: '', audience: 'all' });
      setSelectedIds([]);
      flashMsg('Homework assigned');
    } catch (err) {
      flashMsg(`Could not save: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const removeHomework = async (h: Homework) => {
    if (!window.confirm(`Delete "${h.title}"? Submissions stay but lose their link.`)) return;
    try {
      await deleteDoc(doc(db, 'homework', h.id));
      flashMsg('Homework deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Homework & Assignments" subtitle="Set homework per key stage, review submissions and grade with feedback.">
        <button
          onClick={() => setCreateOpen(true)}
          className="btn-primary px-6 py-3 text-sm font-bold shadow-lg shadow-primary/20 flex items-center space-x-2"
        >
          <Plus size={18} />
          <span>New Homework</span>
        </button>
      </PageHeader>

      <Flash message={flash} />

      {/* Tabs */}
      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1 w-fit">
        {([['homework', 'Homework', NotebookPen], ['doubts', `Doubt Q&A${openDoubts ? ` (${openDoubts} open)` : ''}`, HelpCircle]] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              tab === key ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'homework' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <StatCard title="Homework Set" value={homework.items.length} icon={NotebookPen} tone="blue" />
            <StatCard title="Key Stages Covered" value={new Set(homework.items.map((h) => h.keyStage)).size} icon={Users} tone="purple" />
            <StatCard title="Open Doubts" value={openDoubts} icon={HelpCircle} tone={openDoubts ? 'orange' : 'green'} hint="Student questions awaiting an answer" />
          </div>

          <DataTableCard>
            <div className="p-8 border-b border-neutral-100 flex flex-col md:flex-row md:items-center gap-4 justify-between">
              <div className="relative w-full max-w-md">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search homework by title or subject…"
                  className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['all', ...KEY_STAGES] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setStageFilter(f)}
                    className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                      stageFilter === f ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
                    }`}
                  >
                    {f === 'all' ? 'All Stages' : f}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <TableHead cols={['Homework', 'Key Stage', 'Due', 'Set For', 'Actions']} alignRight />
                <tbody className="divide-y divide-neutral-100">
                  {homework.loading ? (
                    <tr><td colSpan={5}><Loading /></td></tr>
                  ) : homework.error ? (
                    <tr><td colSpan={5} className="p-8"><ErrorPanel message={homework.error} /></td></tr>
                  ) : filtered.length > 0 ? filtered.map((h) => (
                    <tr key={h.id} className="hover:bg-neutral-50 transition-all">
                      <td className="px-6 md:px-8 py-6">
                        <p className="font-bold text-neutral-900">{h.title}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest mt-1">{h.subject}</p>
                        {h.attachmentUrl && (
                          <a
                            href={h.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1 mt-1"
                          >
                            <LinkIcon size={12} /> attachment
                          </a>
                        )}
                      </td>
                      <td className="px-6 md:px-8 py-6">
                        <span className="px-3 py-1 bg-primary/5 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">
                          {KEY_STAGE_LABELS[h.keyStage] ?? h.keyStage}
                        </span>
                      </td>
                      <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">{fmtDateTime(h.dueDate)}</td>
                      <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">
                        {h.audience === 'all' ? 'All students' : `${h.studentIds?.length ?? 0} selected`}
                      </td>
                      <td className="px-6 md:px-8 py-6">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setViewing(h)}
                            className="px-3 py-2 rounded-xl bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest hover:bg-primary/20 transition-all"
                          >
                            Submissions
                          </button>
                          <button
                            onClick={() => removeHomework(h)}
                            className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                            title="Delete homework"
                            aria-label={`Delete ${h.title}`}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState message="No homework set yet." hint="Use “New Homework” to assign the first task." />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </DataTableCard>
        </>
      ) : (
        <DoubtsPanel doubts={doubts.items} loading={doubts.loading} error={doubts.error} onFlash={flashMsg} />
      )}

      {/* ---- Create modal ---- */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New Homework" subtitle="Assign a task to a key stage — students see it instantly in their portal.">
        <form onSubmit={createHomework} className="space-y-6">
          <Field label="Title">
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
              placeholder="e.g. Algebra worksheet 4 — quadratics"
            />
          </Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Subject">
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={inputCls}>
                {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Key stage / course">
              <select value={form.keyStage} onChange={(e) => setForm({ ...form, keyStage: e.target.value as KeyStage })} className={inputCls}>
                {KEY_STAGES.map((k) => <option key={k} value={k}>{KEY_STAGE_LABELS[k]}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Due date & time">
              <input
                required
                type="datetime-local"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label="Attachment link (optional)">
              <input
                type="url"
                value={form.attachmentUrl}
                onChange={(e) => setForm({ ...form, attachmentUrl: e.target.value })}
                className={inputCls}
                placeholder="https://… (worksheet PDF, slides…)"
              />
            </Field>
          </div>
          <Field label="Instructions">
            <textarea
              required
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={areaCls}
              placeholder="What should students do? Any page/exercise references…"
            />
          </Field>

          <Field label="Assign to">
            <div className="flex flex-wrap gap-2 mb-3">
              {(['all', 'selected'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setForm({ ...form, audience: mode })}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                    form.audience === mode ? 'bg-primary text-white' : 'bg-neutral-100 text-neutral-400'
                  }`}
                >
                  {mode === 'all' ? 'All students' : 'Select students'}
                </button>
              ))}
            </div>
            {form.audience === 'selected' && (
              <div className="max-h-44 overflow-y-auto bg-neutral-50 rounded-2xl p-3 space-y-1">
                {students.items
                  .filter((s) => s.status === 'active')
                  .map((s) => (
                    <label key={s.id} className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))
                        }
                        className="accent-primary w-4 h-4"
                      />
                      <span className="text-sm font-bold text-neutral-700">{s.name}</span>
                      <span className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{s.yearGroup}</span>
                    </label>
                  ))}
                {students.items.filter((s) => s.status === 'active').length === 0 && (
                  <p className="text-xs text-neutral-400 font-bold px-3 py-2">No active students found.</p>
                )}
              </div>
            )}
          </Field>

          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-100">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm flex items-center gap-2">
              {saving && <Loader2 size={16} className="animate-spin" />}
              Assign Homework
            </button>
          </div>
        </form>
      </Modal>

      {/* ---- Submissions modal ---- */}
      <SubmissionsModal homework={viewing} onClose={() => setViewing(null)} onFlash={flashMsg} />
    </div>
  );
};

// ============================================================
// Submissions modal — full class roster with per-student status
// and inline grading.
// ============================================================

const SubmissionsModal: React.FC<{
  homework: Homework | null;
  onClose: () => void;
  onFlash: (m: string) => void;
}> = ({ homework: hw, onClose, onFlash }) => {
  const { user } = useAuth();
  const [marksInput, setMarksInput] = useState<Record<string, string>>({});
  const [feedbackInput, setFeedbackInput] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const submissions = useLiveQuery<HomeworkSubmission>(
    () => query(collection(db, 'homework_submissions'), where('homeworkId', '==', hw?.id ?? '')),
    [hw?.id]
  );
  const allStudents = useLiveQuery<StudentRecord>(
    () => query(collection(db, 'students'), orderBy('createdAt', 'desc')),
    []
  );

  if (!hw) return null;

  const roster: Array<{ student: StudentRecord; submission?: HomeworkSubmission }> = (() => {
    const audience = allStudents.items.filter((s) =>
      hw.audience === 'all' ? s.status === 'active' : (hw.studentIds ?? []).includes(s.id)
    );
    const rows = audience.map((student) => ({
      student,
      submission: submissions.items.find((sub) => sub.studentId === student.id),
    }));
    // Portal students who submitted but are not in the local students
    // collection must still be visible + gradeable (merge by uid).
    const seen = new Set(audience.map((s) => s.id));
    for (const sub of submissions.items) {
      if (seen.has(sub.studentId)) continue;
      seen.add(sub.studentId);
      rows.push({
        student: {
          id: sub.studentId,
          name: sub.studentName || 'Student',
          yearGroup: '—',
          parentName: '—',
          parentEmail: '—',
          subjects: [],
          status: 'active',
        } as StudentRecord,
        submission: sub,
      });
    }
    return rows;
  })();

  const saveGrade = async (studentId: string, submission: HomeworkSubmission | undefined, isLate: boolean) => {
    const marks = marksInput[studentId];
    const feedback = feedbackInput[studentId] ?? submission?.feedback ?? '';
    setSavingId(studentId);
    try {
      if (submission) {
        await updateDoc(doc(db, 'homework_submissions', submission.id), {
          status: 'checked',
          marks: marks !== undefined && marks !== '' ? Number(marks) : submission.marks ?? null,
          feedback,
          checkedBy: user?.uid ?? '',
          checkedByName: user?.displayName || user?.email || 'Staff',
          checkedAt: serverTimestamp(),
        });
      } else {
        // No submission — staff can still record an assessed mark.
        await addDoc(collection(db, 'homework_submissions'), {
          homeworkId: hw.id,
          homeworkTitle: hw.title,
          studentId,
          studentName: roster.find((r) => r.student.id === studentId)?.student.name ?? '',
          status: 'checked',
          notes: '',
          fileUrl: '',
          marks: marks !== undefined && marks !== '' ? Number(marks) : null,
          maxMarks: 100,
          feedback,
          checkedBy: user?.uid ?? '',
          checkedByName: user?.displayName || user?.email || 'Staff',
          checkedAt: serverTimestamp(),
          submittedAt: null,
        });
      }
      onFlash(isLate ? `Graded (late submission)` : 'Grade & feedback saved');
    } catch (err) {
      onFlash(`Could not save: ${(err as Error).message}`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Modal
      open={!!hw}
      onClose={onClose}
      wide
      title={hw.title}
      subtitle={`${hw.subject} · ${KEY_STAGE_LABELS[hw.keyStage] ?? hw.keyStage} · due ${fmtDateTime(hw.dueDate)}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {HOMEWORK_STATUSES.map((st) => (
            <span key={st} className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-neutral-400">
              <StatusBadge status={st} /> {roster.filter((r) => (r.submission?.status ?? 'pending') === st).length}
            </span>
          ))}
        </div>
        {submissions.loading || allStudents.loading ? (
          <Loading />
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left min-w-[720px]">
              <thead>
                <tr className="bg-neutral-50">
                  {['Student', 'Status', 'Submitted', 'Marks /100', 'Feedback'].map((c) => (
                    <th key={c} className="px-4 py-3 text-xs font-black text-neutral-400 uppercase tracking-widest">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {roster.map(({ student, submission }) => {
                  const isLate =
                    submission?.submittedAt && submission.submittedAt.seconds * 1000 > hw.dueDate.seconds * 1000;
                  return (
                    <tr key={student.id} className="align-top">
                      <td className="px-4 py-4">
                        <p className="font-bold text-neutral-900 text-sm">{student.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{student.yearGroup}</p>
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={isLate && submission?.status === 'submitted' ? 'late' : submission?.status ?? 'pending'} />
                      </td>
                      <td className="px-4 py-4 text-sm">
                        {submission?.submittedAt ? (
                          <div className="space-y-1">
                            <p className="text-neutral-500 font-medium">{fmtDateTime(submission.submittedAt)}</p>
                            {submission.notes && <p className="text-xs text-neutral-400 line-clamp-2 max-w-[200px]">{submission.notes}</p>}
                            {submission.fileUrl && (
                              <a href={submission.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1">
                                <LinkIcon size={12} /> work file
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-neutral-300 text-xs font-bold">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          defaultValue={submission?.marks ?? ''}
                          onChange={(e) => setMarksInput((prev) => ({ ...prev, [student.id]: e.target.value }))}
                          className="w-20 bg-neutral-100 border-none rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                          placeholder="—"
                        />
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-start gap-2 min-w-[220px]">
                          <textarea
                            rows={2}
                            defaultValue={submission?.feedback ?? ''}
                            onChange={(e) => setFeedbackInput((prev) => ({ ...prev, [student.id]: e.target.value }))}
                            className="flex-1 bg-neutral-100 border-none rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                            placeholder="Feedback for the student…"
                          />
                          <button
                            onClick={() => saveGrade(student.id, submission, !!isLate)}
                            disabled={savingId === student.id}
                            className="btn-primary px-4 py-2 rounded-xl text-xs shrink-0 flex items-center gap-1.5"
                            title="Save mark & feedback"
                          >
                            {savingId === student.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                            Save
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {roster.length === 0 && (
                  <tr><td colSpan={5}><EmptyState message="No students match this homework’s audience." /></td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ============================================================
// Doubt Q&A — staff/tutor answers to student questions.
// ============================================================

const DoubtsPanel: React.FC<{
  doubts: DoubtThread[];
  loading: boolean;
  error: string | null;
  onFlash: (m: string) => void;
}> = ({ doubts, loading, error, onFlash }) => {
  const { user } = useAuth();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const reply = async (d: DoubtThread) => {
    const answer = (answers[d.id] ?? '').trim();
    if (!answer) return;
    setSavingId(d.id);
    try {
      await updateDoc(doc(db, 'doubt_threads', d.id), {
        answer,
        answeredBy: user?.uid ?? '',
        answeredByName: user?.displayName || user?.email || 'Staff',
        answeredAt: serverTimestamp(),
      });
      setAnswers((prev) => ({ ...prev, [d.id]: '' }));
      onFlash('Answer posted — the student sees it in their portal');
    } catch (err) {
      onFlash(`Could not answer: ${(err as Error).message}`);
    } finally {
      setSavingId(null);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorPanel message={error} />;
  if (doubts.length === 0) return <EmptyState message="No student doubts yet." hint="Students ask from My Progress → Ask a doubt." />;

  return (
    <div className="space-y-4">
      {doubts.map((d) => (
        <div key={d.id} className="bg-white p-6 md:p-8 rounded-[2rem] border border-neutral-100 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-3">
              <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">{d.subject}</span>
              <p className="text-sm font-black text-neutral-900">{d.studentName}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={d.answer ? 'answered' : 'open'} />
              <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest flex items-center gap-1">
                <Clock size={11} /> {fmtDate(d.createdAt)}
              </span>
            </div>
          </div>
          <p className="text-sm text-neutral-700 font-medium leading-relaxed mb-4">{d.question}</p>
          {d.answer ? (
            <div className="bg-green-50/60 border border-green-100 rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-green-600 mb-1 flex items-center gap-1">
                <MessageSquareReply size={12} /> {d.answeredByName || 'Tutor'} answered
              </p>
              <p className="text-sm text-neutral-700 font-medium">{d.answer}</p>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row items-start md:items-center gap-3">
              <textarea
                rows={2}
                value={answers[d.id] ?? ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [d.id]: e.target.value }))}
                className="flex-1 w-full bg-neutral-100 border-none rounded-2xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                placeholder="Write your answer…"
              />
              <button
                onClick={() => reply(d)}
                disabled={savingId === d.id || !(answers[d.id] ?? '').trim()}
                className="btn-primary px-6 py-3 text-sm flex items-center gap-2 shrink-0"
              >
                {savingId === d.id ? <Loader2 size={16} className="animate-spin" /> : <MessageSquareReply size={16} />}
                Post Answer
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default HomeworkManager;
