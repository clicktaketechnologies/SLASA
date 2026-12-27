import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ListChecks,
  Clock,
  Play,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Timer,
  Target,
  Flame,
} from 'lucide-react';
import { collection, query, orderBy, where, addDoc, Timestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { fmtDateTime } from '../lib/format';
import { useLiveQuery, StatusBadge, EmptyState, Loading, ErrorPanel, Flash, useFlash } from './ui';
import { QuestionBankItem, QuizAttempt } from '../types';

type Phase = 'setup' | 'running' | 'result';

const SECONDS_PER_QUESTION = 60;

const fmtCountdown = (s: number): string => {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

const StudentQuizzes: React.FC = () => {
  const [flash, flashMsg] = useFlash();
  const uid = auth.currentUser?.uid ?? '';

  const bank = useLiveQuery<QuestionBankItem>(
    () => query(collection(db, 'question_bank'), orderBy('createdAt', 'desc')),
    []
  );
  const attempts = useLiveQuery<QuizAttempt>(
    () => query(collection(db, 'quiz_attempts'), where('studentId', '==', uid)),
    [uid]
  );

  // ---- quiz state ----
  const [phase, setPhase] = useState<Phase>('setup');
  const [subject, setSubject] = useState('all');
  const [topic, setTopic] = useState('all');
  const [count, setCount] = useState(5);
  const [questions, setQuestions] = useState<QuestionBankItem[]>([]);
  const [answers, setAnswers] = useState<number[]>([]);
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [result, setResult] = useState<{ score: number; weakTopics: string[] } | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const submittedRef = useRef(false); // guards the auto-submit effect

  const subjects = useMemo(() => Array.from(new Set(bank.items.map((q) => q.subject))).sort(), [bank.items]);
  const topics = useMemo(
    () => Array.from(new Set(bank.items.filter((q) => subject === 'all' || q.subject === subject).map((q) => q.topic))).sort(),
    [bank.items, subject]
  );
  const pool = useMemo(
    () => bank.items.filter((q) => (subject === 'all' || q.subject === subject) && (topic === 'all' || q.topic === topic)),
    [bank.items, subject, topic]
  );

  // ---- countdown / auto-submit ----
  useEffect(() => {
    if (phase !== 'running') return;
    if (remaining <= 0) {
      finishQuiz(true);
      return;
    }
    const t = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, remaining]);

  const startQuiz = () => {
    if (pool.length === 0) {
      flashMsg('No questions available for this selection yet');
      return;
    }
    const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(count, pool.length));
    submittedRef.current = false;
    setQuestions(picked);
    setAnswers(Array(picked.length).fill(-1));
    setCurrent(0);
    setRemaining(picked.length * SECONDS_PER_QUESTION);
    setResult(null);
    setPhase('running');
  };

  const finishQuiz = (auto: boolean) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    // score + weak topics
    let score = 0;
    const weak = new Set<string>();
    questions.forEach((q, i) => {
      if (answers[i] === q.correctIndex) score++;
      else weak.add(q.topic);
    });
    const weakTopics = Array.from(weak);
    setResult({ score, weakTopics });
    setPhase('result');

    const attempt: Omit<QuizAttempt, 'id'> = {
      studentId: uid,
      studentName: auth.currentUser?.displayName || auth.currentUser?.email || 'Student',
      subject: subject === 'all' ? 'Mixed' : subject,
      questionIds: questions.map((q) => q.id),
      answers,
      score,
      total: questions.length,
      durationSec: questions.length * SECONDS_PER_QUESTION - remaining,
      weakTopics,
      startedAt: Timestamp.fromMillis(Date.now() - (questions.length * SECONDS_PER_QUESTION - remaining) * 1000),
      completedAt: Timestamp.fromMillis(Date.now()),
    };
    setSavingAttempt(true);
    addDoc(collection(db, 'quiz_attempts'), attempt)
      .catch((err: Error) => flashMsg(`Could not save attempt: ${err.message}`))
      .finally(() => setSavingAttempt(false));

    if (auto) flashMsg('Time is up — the quiz was submitted automatically');
  };

  const selectOption = (idx: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[current] = next[current] === idx ? -1 : idx;
      return next;
    });
  };

  // ---------- render ----------
  const bankLoading = bank.loading;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">MCQs & Quizzes</h1>
        <p className="text-neutral-500 font-medium">Timed multiple-choice practice — instant marking, explanations and weak-topic tags.</p>
      </div>

      <Flash message={flash} />

      {bankLoading ? (
        <Loading />
      ) : bank.error ? (
        <ErrorPanel message={bank.error} />
      ) : (
        <>
          {phase === 'setup' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* setup card */}
              <div className="lg:col-span-2 bg-white p-8 md:p-10 rounded-[3rem] border border-neutral-100 shadow-sm space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-1">Subject</label>
                    <select
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setTopic('all');
                      }}
                      className="w-full bg-neutral-100 border-none rounded-2xl px-5 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 outline-none cursor-pointer"
                    >
                      <option value="all">All subjects ({bank.items.length} questions)</option>
                      {subjects.map((s) => {
                        const n = bank.items.filter((q) => q.subject === s).length;
                        return <option key={s}>{s} ({n})</option>;
                      })}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-1">Topic (optional)</label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full bg-neutral-100 border-none rounded-2xl px-5 py-3.5 text-sm focus:ring-2 focus:ring-primary/20 outline-none cursor-pointer"
                    >
                      <option value="all">All topics</option>
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-neutral-400 ml-1">Number of questions</label>
                  <div className="flex flex-wrap gap-2">
                    {[5, 10, 15, 20].map((n) => (
                      <button
                        key={n}
                        onClick={() => setCount(n)}
                        className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                          count === n ? 'bg-primary text-white shadow-md' : 'bg-neutral-100 text-neutral-400 hover:text-neutral-600'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="bg-blue-50/60 border border-blue-100 rounded-2xl p-4 flex items-center gap-3">
                  <Timer size={18} className="text-blue-500 shrink-0" />
                  <p className="text-xs text-blue-700 font-bold">
                    {pool.length} question{pool.length === 1 ? '' : 's'} available for this selection · 1 minute per question · auto-submit when time runs out
                  </p>
                </div>
                <button
                  onClick={startQuiz}
                  disabled={pool.length === 0}
                  className="btn-primary px-10 py-4 text-sm font-bold shadow-lg shadow-primary/20 flex items-center gap-2 disabled:opacity-40"
                >
                  <Play size={18} />
                  Start Quiz
                </button>
              </div>

              {/* past attempts */}
              <div className="bg-white p-8 rounded-[3rem] border border-neutral-100 shadow-sm">
                <h3 className="text-lg font-black text-neutral-900 tracking-tight mb-6">My Past Attempts</h3>
                {attempts.items.length === 0 ? (
                  <p className="text-sm text-neutral-400 font-bold">No attempts yet — take your first quiz!</p>
                ) : (
                  <div className="space-y-3">
                    {attempts.items.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex items-center justify-between bg-neutral-50 rounded-2xl px-4 py-3">
                        <div>
                          <p className="text-sm font-black text-neutral-800">{a.subject}</p>
                          <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">{fmtDateTime(a.completedAt)}</p>
                        </div>
                        <div className="text-right">
                          <p className={`font-black text-sm ${a.score / a.total >= 0.7 ? 'text-green-600' : a.score / a.total >= 0.5 ? 'text-orange-500' : 'text-red-500'}`}>
                            {a.score}/{a.total}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {phase === 'running' && questions.length > 0 && (
            <div className="max-w-3xl mx-auto space-y-6">
              {/* progress + timer */}
              <div className="bg-white p-5 rounded-[2rem] border border-neutral-100 shadow-sm flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ListChecks size={18} className="text-primary" />
                  <span className="text-xs font-black uppercase tracking-widest text-neutral-400">
                    Question {current + 1} / {questions.length}
                  </span>
                </div>
                <div className="flex-1 h-2 bg-neutral-100 rounded-full overflow-hidden mx-2">
                  <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${((current + 1) / questions.length) * 100}%` }} />
                </div>
                <span className={`flex items-center gap-1.5 font-black text-sm tabular-nums ${remaining <= 30 ? 'text-red-500' : 'text-neutral-700'}`}>
                  <Clock size={16} />
                  {fmtCountdown(remaining)}
                </span>
              </div>

              {/* question */}
              <div className="bg-white p-8 md:p-10 rounded-[3rem] border border-neutral-100 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">{questions[current].subject}</span>
                  <span className="px-3 py-1 bg-neutral-100 text-neutral-500 text-[10px] font-black uppercase tracking-widest rounded-full">{questions[current].topic}</span>
                  <StatusBadge status={questions[current].difficulty} />
                </div>
                <h3 className="text-xl font-black text-neutral-900 leading-snug mb-8">{questions[current].question}</h3>
                <div className="space-y-3">
                  {questions[current].options.map((opt, i) => {
                    const selected = answers[current] === i;
                    return (
                      <button
                        key={i}
                        onClick={() => selectOption(i)}
                        className={`w-full text-left px-6 py-4 rounded-2xl border-2 font-bold text-sm transition-all flex items-center gap-4 ${
                          selected
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-neutral-100 bg-neutral-50 text-neutral-600 hover:border-neutral-200'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                            selected ? 'bg-primary text-white' : 'bg-neutral-200 text-neutral-500'
                          }`}
                        >
                          {String.fromCharCode(65 + i)}
                        </span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between mt-8 pt-6 border-t border-neutral-100">
                  <button
                    onClick={() => setCurrent((c) => Math.max(0, c - 1))}
                    disabled={current === 0}
                    className="px-5 py-2.5 text-sm font-bold text-neutral-400 hover:text-neutral-600 rounded-xl disabled:opacity-30"
                  >
                    Back
                  </button>
                  {current < questions.length - 1 ? (
                    <button
                      onClick={() => setCurrent((c) => c + 1)}
                      className="btn-primary px-8 py-3 text-sm flex items-center gap-2"
                    >
                      Next <ChevronRight size={16} />
                    </button>
                  ) : (
                    <button onClick={() => finishQuiz(false)} className="btn-primary px-8 py-3 text-sm flex items-center gap-2">
                      <CheckCircle2 size={16} /> Submit Quiz
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {phase === 'result' && result && questions.length > 0 && (
            <div className="max-w-3xl mx-auto space-y-6">
              {/* score summary */}
              <div className="bg-neutral-900 text-white p-10 rounded-[3rem] shadow-xl relative overflow-hidden">
                <div className="relative z-10">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40 mb-2">Quiz Complete{savingAttempt ? ' · saving…' : ''}</p>
                  <div className="flex items-end gap-4 mb-6">
                    <p className="text-6xl font-black tracking-tight">
                      {result.score}
                      <span className="text-2xl text-white/40">/{questions.length}</span>
                    </p>
                    <p className="text-lg font-black text-secondary pb-2">{Math.round((result.score / questions.length) * 100)}%</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.weakTopics.length > 0 ? (
                      result.weakTopics.map((t) => (
                        <span key={t} className="px-3 py-1 bg-red-500/15 text-red-300 text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1">
                          <Flame size={11} /> {t}
                        </span>
                      ))
                    ) : (
                      <span className="px-3 py-1 bg-green-500/15 text-green-300 text-[10px] font-black uppercase tracking-widest rounded-full">
                        No weak topics — brilliant!
                      </span>
                    )}
                  </div>
                </div>
                <div className="absolute -bottom-16 -right-16 w-56 h-56 bg-primary/20 rounded-full blur-3xl" />
              </div>

              {/* per-question review */}
              {questions.map((q, i) => {
                const correct = answers[i] === q.correctIndex;
                return (
                  <div key={q.id} className={`bg-white p-8 rounded-[2.5rem] border shadow-sm ${correct ? 'border-green-100' : 'border-red-100'}`}>
                    <div className="flex items-start gap-3 mb-3">
                      {correct ? (
                        <CheckCircle2 size={22} className="text-green-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle size={22} className="text-red-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-black text-neutral-900 leading-snug">{q.question}</p>
                        <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest mt-1">{q.subject} · {q.topic}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-4">
                      {q.options.map((opt, oi) => {
                        const isCorrect = oi === q.correctIndex;
                        const isPicked = answers[i] === oi;
                        return (
                          <div
                            key={oi}
                            className={`px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 ${
                              isCorrect ? 'bg-green-50 text-green-700' : isPicked ? 'bg-red-50 text-red-600' : 'bg-neutral-50 text-neutral-400'
                            }`}
                          >
                            <span className="text-[10px] font-black">{String.fromCharCode(65 + oi)}</span>
                            <span className="truncate">{opt}</span>
                          </div>
                        );
                      })}
                    </div>
                    {!correct && q.explanation && (
                      <div className="bg-blue-50/60 border border-blue-100 rounded-2xl p-4 flex items-start gap-2">
                        <Target size={16} className="text-blue-500 shrink-0 mt-0.5" />
                        <p className="text-sm text-blue-800 font-medium leading-relaxed">
                          <span className="font-black">Why: </span>
                          {q.explanation}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                onClick={() => setPhase('setup')}
                className="btn-primary px-10 py-4 text-sm font-bold shadow-lg shadow-primary/20 flex items-center gap-2 mx-auto"
              >
                <Play size={18} /> Take Another Quiz
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default StudentQuizzes;
