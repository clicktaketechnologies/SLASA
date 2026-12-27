import React, { useMemo, useRef, useState } from 'react';
import {
  ListChecks,
  Plus,
  Search,
  Trash2,
  Upload,
  FileJson,
  Download,
  CheckCircle2,
  Loader2,
  Clock,
} from 'lucide-react';
import { collection, query, orderBy, doc, addDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { exportCsv, fmtDateTime } from '../lib/format';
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
import { QuestionBankItem, QuestionDifficulty, QuizAttempt, KEY_STAGES, KEY_STAGE_LABELS, KeyStage } from '../types';

const DIFFICULTIES: QuestionDifficulty[] = ['easy', 'medium', 'hard'];

/** Parse a CSV line honouring quoted fields (basic RFC 4180). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

const CSV_HEADER = ['subject', 'topic', 'difficulty', 'question', 'optionA', 'optionB', 'optionC', 'optionD', 'correct', 'explanation', 'keyStage'];

/** Normalise a raw row (CSV array or JSON object) into a QuestionBankItem draft; null when invalid. */
function normalizeIncoming(raw: string[] | Record<string, unknown>): Omit<QuestionBankItem, 'id'> | { error: string } {
  const g = (key: string, idx: number): string => {
    if (Array.isArray(raw)) return (raw[idx] ?? '').trim();
    const obj = raw as Record<string, unknown>;
    const v = obj[key] ?? obj[key.toLowerCase()] ?? obj[key.replace(/^./, (c) => c.toLowerCase())];
    return v == null ? '' : String(v).trim();
  };
  const question = g('question', 3);
  const options = [g('optionA', 4), g('optionB', 5), g('optionC', 6), g('optionD', 7)];
  const correctRaw = g('correct', 8);
  const correctIndex = /^[0-3]$/.test(correctRaw)
    ? Number(correctRaw)
    : ['a', 'b', 'c', 'd'].indexOf(correctRaw.toLowerCase());
  const subject = g('subject', 0);
  const topic = g('topic', 1);
  if (!question) return { error: 'missing question text' };
  if (options.some((o) => !o)) return { error: 'needs all 4 options' };
  if (correctIndex < 0 || correctIndex > 3) return { error: 'correct must be 0-3 or A-D' };
  if (!subject || !topic) return { error: 'missing subject/topic' };
  const difficultyRaw = g('difficulty', 2).toLowerCase();
  const difficulty = (DIFFICULTIES.includes(difficultyRaw as QuestionDifficulty) ? difficultyRaw : 'medium') as QuestionDifficulty;
  const keyStageRaw = g('keyStage', 10);
  const keyStage = (KEY_STAGES.includes(keyStageRaw as KeyStage) ? keyStageRaw : undefined) as KeyStage | undefined;
  return {
    subject,
    topic,
    difficulty,
    question,
    options,
    correctIndex,
    explanation: g('explanation', 9),
    keyStage,
    createdBy: '',
    createdByName: '',
    createdAt: { seconds: 0, nanoseconds: 0 },
  };
}

const QuizManager: React.FC = () => {
  const { user } = useAuth();
  const [flash, flashMsg] = useFlash();
  const [tab, setTab] = useState<'bank' | 'attempts'>('bank');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const bank = useLiveQuery<QuestionBankItem>(
    () => query(collection(db, 'question_bank'), orderBy('createdAt', 'desc')),
    []
  );
  const attempts = useLiveQuery<QuizAttempt>(
    () => query(collection(db, 'quiz_attempts'), orderBy('completedAt', 'desc')),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bank.items.filter((it) => {
      if (subjectFilter !== 'all' && it.subject !== subjectFilter) return false;
      if (!q) return true;
      return [it.question, it.topic, it.subject].some((v) => String(v).toLowerCase().includes(q));
    });
  }, [bank.items, search, subjectFilter]);

  // ---- add question form ----
  const emptyForm = {
    subject: 'Maths',
    topic: '',
    difficulty: 'medium' as QuestionDifficulty,
    keyStage: 'KS3' as KeyStage,
    question: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    explanation: '',
  };
  const [form, setForm] = useState(emptyForm);

  const addQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addDoc(collection(db, 'question_bank'), {
        ...form,
        keyStage: form.keyStage,
        createdBy: user?.uid ?? '',
        createdByName: user?.displayName || user?.email || 'Staff',
        createdAt: serverTimestamp(),
      });
      setForm(emptyForm);
      setAddOpen(false);
      flashMsg('Question added to the bank');
    } catch (err) {
      flashMsg(`Could not save: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const removeQuestion = async (q: QuestionBankItem) => {
    if (!window.confirm('Delete this question from the bank?')) return;
    try {
      await deleteDoc(doc(db, 'question_bank', q.id));
      flashMsg('Question deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  // ---- bulk import ----
  const [importOpen, setImportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{ items: Omit<QuestionBankItem, 'id'>[]; errors: string[]; fileName: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const errors: string[] = [];
    const items: Omit<QuestionBankItem, 'id'>[] = [];
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setImportPreview({ items: [], errors: ['Invalid JSON file'], fileName: file.name });
        return;
      }
      const arr = (
        Array.isArray(parsed)
          ? parsed
          : Array.isArray((parsed as Record<string, unknown>)?.questions)
            ? (parsed as Record<string, unknown>).questions
            : []
      ) as unknown[];
      arr.forEach((row, i) => {
        const res = normalizeIncoming(row as Record<string, unknown>);
        if ('error' in res) errors.push(`Row ${i + 1}: ${res.error}`);
        else items.push(res);
      });
    } else {
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      // Detect + drop a header row.
      const first = parseCsvLine(lines[0] ?? '');
      const start = first.some((h) => CSV_HEADER.includes(h.toLowerCase())) ? 1 : 0;
      for (let i = start; i < lines.length; i++) {
        const res = normalizeIncoming(parseCsvLine(lines[i]));
        if ('error' in res) errors.push(`Line ${i + 1}: ${res.error}`);
        else items.push(res);
      }
    }
    setImportPreview({ items, errors, fileName: file.name });
  };

  const commitImport = async () => {
    if (!importPreview?.items.length) return;
    setImporting(true);
    try {
      // Sequential writes keep the Turso shim happy and let us report progress.
      for (const item of importPreview.items) {
        await addDoc(collection(db, 'question_bank'), {
          ...item,
          createdBy: user?.uid ?? '',
          createdByName: user?.displayName || user?.email || 'Staff',
          createdAt: serverTimestamp(),
        });
      }
      flashMsg(`${importPreview.items.length} questions imported`);
      setImportPreview(null);
      setImportOpen(false);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      flashMsg(`Import failed: ${(err as Error).message}`);
    } finally {
      setImporting(false);
    }
  };

  const exportBank = () => {
    exportCsv(
      `slasa-question-bank-${new Date().toISOString().slice(0, 10)}.csv`,
      CSV_HEADER,
      filtered.map((q) => [
        q.subject,
        q.topic,
        q.difficulty,
        q.question,
        ...q.options,
        String(q.correctIndex),
        q.explanation,
        q.keyStage ?? '',
      ])
    );
  };

  return (
    <div className="space-y-8">
      <PageHeader title="MCQs & Quizzes" subtitle="Question bank for timed student quizzes — add, bulk-import and review attempts.">
        <button
          onClick={() => setImportOpen(true)}
          className="bg-white border border-neutral-200 px-5 py-3 rounded-2xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center space-x-2"
        >
          <Upload size={16} />
          <span>Bulk Import</span>
        </button>
        <button
          onClick={() => setAddOpen(true)}
          className="btn-primary px-6 py-3 text-sm font-bold shadow-lg shadow-primary/20 flex items-center space-x-2"
        >
          <Plus size={18} />
          <span>Add Question</span>
        </button>
      </PageHeader>

      <Flash message={flash} />

      <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1 w-fit">
        {([['bank', 'Question Bank', ListChecks], ['attempts', `Quiz Attempts${attempts.items.length ? ` (${attempts.items.length})` : ''}`, Clock]] as const).map(([key, label, Icon]) => (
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

      {tab === 'bank' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <StatCard title="Questions" value={bank.items.length} icon={ListChecks} tone="blue" />
            <StatCard title="Subjects Covered" value={new Set(bank.items.map((q) => q.subject)).size} icon={FileJson} tone="purple" />
            <StatCard
              title="Quiz Attempts"
              value={attempts.items.length}
              icon={Clock}
              tone="orange"
              hint="Completed timed quizzes by students"
            />
          </div>

          <DataTableCard>
            <div className="p-8 border-b border-neutral-100 flex flex-col md:flex-row md:items-center gap-4 justify-between">
              <div className="relative w-full max-w-md">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search question, topic…"
                  className="w-full bg-neutral-100 border-none rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
                />
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={exportBank}
                  className="px-4 py-2.5 rounded-xl border border-neutral-200 text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center gap-2"
                >
                  <Download size={16} /> Export CSV
                </button>
                <div className="flex flex-wrap gap-1">
                  {['all', ...SUBJECTS].map((s) => (
                    <button
                      key={s}
                      onClick={() => setSubjectFilter(s)}
                      className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        subjectFilter === s ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      {s === 'all' ? 'All' : s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <TableHead cols={['Question', 'Subject / Topic', 'Difficulty', 'Answer', 'Actions']} alignRight />
                <tbody className="divide-y divide-neutral-100">
                  {bank.loading ? (
                    <tr><td colSpan={5}><Loading /></td></tr>
                  ) : bank.error ? (
                    <tr><td colSpan={5} className="p-8"><ErrorPanel message={bank.error} /></td></tr>
                  ) : filtered.length > 0 ? filtered.map((q) => (
                    <tr key={q.id} className="hover:bg-neutral-50 transition-all align-top">
                      <td className="px-6 md:px-8 py-6 max-w-md">
                        <p className="font-bold text-neutral-900 text-sm leading-snug">{q.question}</p>
                        <p className="text-xs text-neutral-400 mt-1">
                          {q.options.map((o, i) => (
                            <span key={i} className={i === q.correctIndex ? 'text-green-600 font-bold' : ''}>
                              {String.fromCharCode(65 + i)}. {o}{i < 3 ? ' · ' : ''}
                            </span>
                          ))}
                        </p>
                      </td>
                      <td className="px-6 md:px-8 py-6">
                        <p className="text-sm font-bold text-neutral-800">{q.subject}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{q.topic}{q.keyStage ? ` · ${q.keyStage}` : ''}</p>
                      </td>
                      <td className="px-6 md:px-8 py-6"><StatusBadge status={q.difficulty} /></td>
                      <td className="px-6 md:px-8 py-6 text-sm font-black text-green-600">{String.fromCharCode(65 + q.correctIndex)}</td>
                      <td className="px-6 md:px-8 py-6">
                        <div className="flex justify-end">
                          <button
                            onClick={() => removeQuestion(q)}
                            className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                            title="Delete question"
                            aria-label="Delete question"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState
                          message="The question bank is empty."
                          hint="Add questions one by one or bulk-import a CSV/JSON file — students practise them in timed quizzes."
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </DataTableCard>
        </>
      ) : (
        <DataTableCard>
          <div className="p-8 border-b border-neutral-100">
            <h3 className="text-lg font-black text-neutral-900 tracking-tight">Student Quiz Attempts</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <TableHead cols={['Student', 'Subject', 'Score', 'Weak Topics', 'Completed']} />
              <tbody className="divide-y divide-neutral-100">
                {attempts.loading ? (
                  <tr><td colSpan={5}><Loading /></td></tr>
                ) : attempts.items.length > 0 ? attempts.items.map((a) => (
                  <tr key={a.id} className="hover:bg-neutral-50 transition-all">
                    <td className="px-6 md:px-8 py-6">
                      <p className="font-bold text-neutral-900 text-sm">{a.studentName}</p>
                    </td>
                    <td className="px-6 md:px-8 py-6 text-sm font-bold text-neutral-600">{a.subject}</td>
                    <td className="px-6 md:px-8 py-6">
                      <span className={`font-black text-sm ${a.score / a.total >= 0.7 ? 'text-green-600' : a.score / a.total >= 0.5 ? 'text-orange-500' : 'text-red-500'}`}>
                        {a.score}/{a.total}
                      </span>
                      <span className="text-xs text-neutral-400 font-bold ml-1">({Math.round((a.score / a.total) * 100)}%)</span>
                    </td>
                    <td className="px-6 md:px-8 py-6">
                      <div className="flex flex-wrap gap-1">
                        {a.weakTopics.length ? a.weakTopics.map((t) => (
                          <span key={t} className="px-2 py-0.5 bg-red-50 text-red-500 text-[10px] font-black rounded-full">{t}</span>
                        )) : <span className="text-xs text-green-600 font-bold">None — great run!</span>}
                      </div>
                    </td>
                    <td className="px-6 md:px-8 py-6 text-sm text-neutral-500 font-medium">{fmtDateTime(a.completedAt)}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={5}><EmptyState message="No quiz attempts yet." /></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </DataTableCard>
      )}

      {/* ---- Add question modal ---- */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add MCQ Question" subtitle="Four options, the correct answer and an explanation shown after each quiz.">
        <form onSubmit={addQuestion} className="space-y-6">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Topic">
              <input required value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className={inputCls} placeholder="e.g. Quadratic equations" />
            </Field>
            <Field label="Difficulty">
              <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as QuestionDifficulty })} className={inputCls}>
                {DIFFICULTIES.map((d) => <option key={d}>{d}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Question">
            <textarea required rows={2} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} className={areaCls} placeholder="Ask one clear question…" />
          </Field>
          <Field label="Options — select the correct one">
            <div className="space-y-2">
              {form.options.map((opt, i) => (
                <div key={i} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, correctIndex: i })}
                    title="Mark as the correct answer"
                    className={`w-9 h-9 rounded-xl font-black text-xs shrink-0 flex items-center justify-center transition-all ${
                      form.correctIndex === i ? 'bg-green-500 text-white' : 'bg-neutral-100 text-neutral-400 hover:bg-neutral-200'
                    }`}
                  >
                    {String.fromCharCode(65 + i)}
                  </button>
                  <input
                    required
                    value={opt}
                    onChange={(e) => {
                      const options = [...form.options];
                      options[i] = e.target.value;
                      setForm({ ...form, options });
                    }}
                    className={inputCls}
                    placeholder={`Option ${String.fromCharCode(65 + i)}`}
                  />
                </div>
              ))}
            </div>
          </Field>
          <Field label="Explanation (shown for wrong answers)">
            <textarea required rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} className={areaCls} placeholder="Why is that the correct answer?" />
          </Field>
          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-100">
            <button type="button" onClick={() => setAddOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm flex items-center gap-2">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              Save Question
            </button>
          </div>
        </form>
      </Modal>

      {/* ---- Bulk import modal ---- */}
      <Modal open={importOpen} onClose={() => { setImportOpen(false); setImportPreview(null); }} title="Bulk Import Questions" subtitle="CSV (header row: subject, topic, difficulty, question, optionA-D, correct, explanation, keyStage) or JSON array.">
        <div className="space-y-6">
          <label className="block border-2 border-dashed border-neutral-200 rounded-[2rem] p-10 text-center cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-all">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            <Upload size={32} className="mx-auto text-neutral-300 mb-3" />
            <p className="font-bold text-neutral-700 text-sm">Click to choose a .csv or .json file</p>
            <p className="text-xs text-neutral-400 font-medium mt-1">correct = 0–3 (index) or A–D · difficulty = easy | medium | hard</p>
          </label>

          {importPreview && (
            <div className="bg-neutral-50 border border-neutral-100 rounded-3xl p-6 space-y-3">
              <p className="text-sm font-black text-neutral-900">
                {importPreview.fileName}: <span className="text-green-600">{importPreview.items.length} valid</span>
                {importPreview.errors.length > 0 && <span className="text-red-500"> · {importPreview.errors.length} skipped</span>}
              </p>
              {importPreview.errors.length > 0 && (
                <ul className="text-xs text-red-500 font-bold space-y-1 max-h-32 overflow-y-auto">
                  {importPreview.errors.slice(0, 8).map((err, i) => <li key={i}>• {err}</li>)}
                </ul>
              )}
              {importPreview.items.length > 0 && (
                <div className="text-xs text-neutral-500 font-medium space-y-1">
                  {importPreview.items.slice(0, 3).map((it, i) => (
                    <p key={i} className="truncate">• {it.question}</p>
                  ))}
                  {importPreview.items.length > 3 && <p>… and {importPreview.items.length - 3} more</p>}
                </div>
              )}
              <button
                onClick={commitImport}
                disabled={importing || importPreview.items.length === 0}
                className="btn-primary px-8 py-3 text-sm flex items-center gap-2"
              >
                {importing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                Import {importPreview.items.length} Questions
              </button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default QuizManager;
