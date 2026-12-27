import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  CheckCircle,
  MessageSquare,
  FileText,
  AlertCircle,
  ChevronRight,
  Star,
  TrendingUp,
  HelpCircle,
  Loader2,
  Send,
} from 'lucide-react';
import {
  collection,
  query,
  orderBy,
  where,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { fmtDate } from '../lib/format';
import { useLiveQuery, StatusBadge, Loading, ErrorPanel, useFlash, Flash, Field, inputCls, areaCls, SUBJECTS } from './ui';
import { Homework, HomeworkSubmission, QuizAttempt, DoubtThread } from '../types';

const StudentPortal = () => {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const [flash, flashMsg] = useFlash();

  // ---- live data ----
  const lessons = useLiveQuery<{ id: string; title: string; subject: string; teacherName?: string }>(
    () => query(collection(db, 'lessons'), orderBy('createdAt', 'desc')),
    []
  );
  const submissions = useLiveQuery<HomeworkSubmission>(
    () => query(collection(db, 'homework_submissions'), where('studentId', '==', uid)),
    [uid]
  );
  const attempts = useLiveQuery<QuizAttempt>(
    () => query(collection(db, 'quiz_attempts'), where('studentId', '==', uid)),
    [uid]
  );
  const allHomework = useLiveQuery<Homework>(
    () => query(collection(db, 'homework'), orderBy('dueDate', 'asc')),
    []
  );
  const doubts = useLiveQuery<DoubtThread>(
    () => query(collection(db, 'doubt_threads'), where('studentId', '==', uid)),
    [uid]
  );

  // ---- doubt form ----
  const [doubtSubject, setDoubtSubject] = useState('Maths');
  const [doubtText, setDoubtText] = useState('');
  const [posting, setPosting] = useState(false);

  const askDoubt = async () => {
    const question = doubtText.trim();
    if (!question) return;
    setPosting(true);
    try {
      await addDoc(collection(db, 'doubt_threads'), {
        studentId: uid,
        studentName: user?.displayName || user?.email || 'Student',
        subject: doubtSubject,
        question,
        createdAt: serverTimestamp(),
      });
      setDoubtText('');
      flashMsg('Doubt posted — a tutor will answer shortly');
    } catch (err) {
      flashMsg(`Could not post: ${(err as Error).message}`);
    } finally {
      setPosting(false);
    }
  };

  // ---- derived stats ----
  const checked = submissions.items.filter((s) => s.status === 'checked');
  const graded = [
    ...checked.filter((s) => s.marks != null).map((s) => ({ label: s.homeworkTitle ?? 'Homework', pct: (s.marks as number), at: s.checkedAt?.seconds ?? s.submittedAt?.seconds ?? 0 })),
    ...attempts.items.map((a) => ({ label: `${a.subject} quiz`, pct: Math.round((a.score / a.total) * 100), at: a.completedAt?.seconds ?? 0 })),
  ].sort((a, b) => a.at - b.at);

  const avgScore = graded.length ? Math.round(graded.reduce((acc, g) => acc + g.pct, 0) / graded.length) : null;
  const avgGrade = avgScore == null ? 'N/A' : avgScore >= 90 ? 'A*' : avgScore >= 80 ? 'A' : avgScore >= 70 ? 'B' : avgScore >= 60 ? 'C' : 'D';

  const chartData = graded.map((g, i) => ({
    name: `${g.label.slice(0, 14)}${g.label.length > 14 ? '…' : ''}`,
    score: g.pct,
    index: i + 1,
  }));

  // Real upcoming tasks: homework not yet submitted.
  const upcomingTasks = useMemo(() => {
    return allHomework.items
      .filter((h) => (h.audience === 'all' || (h.studentIds ?? []).includes(uid)) && !submissions.items.some((s) => s.homeworkId === h.id))
      .sort((a, b) => a.dueDate.seconds - b.dueDate.seconds)
      .slice(0, 4);
  }, [allHomework.items, submissions.items, uid]);

  const weakTopics = useMemo(() => {
    const counts = new Map<string, number>();
    attempts.items.forEach((a) => a.weakTopics.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [attempts.items]);

  return (
    <div className="space-y-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">Student Dashboard</h1>
          <p className="text-neutral-500 font-medium">Welcome back! Here's your personalised learning overview.</p>
        </div>
      </div>

      <Flash message={flash} />

      {/* Progress Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {[
          { label: 'Quizzes Done', value: attempts.items.length.toString(), icon: CheckCircle, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Homework Submitted', value: submissions.items.filter((s) => s.status !== 'pending').length.toString(), icon: Clock, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Open Doubts', value: doubts.items.filter((d) => !d.answer).length.toString(), icon: HelpCircle, color: 'text-orange-600', bg: 'bg-orange-50' },
          { label: 'Avg Grade', value: avgGrade, icon: Star, color: 'text-purple-600', bg: 'bg-purple-50' },
        ].map((stat, i) => (
          <div key={i} className="bg-white p-6 rounded-[2rem] border border-neutral-100 shadow-sm flex items-center space-x-4">
            <div className={`${stat.bg} ${stat.color} p-3 rounded-xl`}>
              <stat.icon size={20} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">{stat.label}</p>
              <p className="text-2xl font-black text-neutral-900 tracking-tight">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* GPA trend */}
      <div className="bg-white p-8 rounded-[3rem] border border-neutral-100 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-2">
          <div>
            <h3 className="text-xl font-black text-neutral-900 tracking-tight flex items-center gap-2">
              <TrendingUp size={20} className="text-primary" /> Progress Trend
            </h3>
            <p className="text-sm text-neutral-400 font-medium">Your marks on checked homework and quiz scores over time.</p>
          </div>
          {avgScore != null && (
            <div className="text-right">
              <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Average</p>
              <p className="text-2xl font-black text-primary">{avgScore}%</p>
            </div>
          )}
        </div>
        {graded.length >= 2 ? (
          <div className="h-64 -ml-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                <XAxis dataKey="index" tick={{ fontSize: 10, fill: '#a3a3a3', fontWeight: 800 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#a3a3a3', fontWeight: 800 }} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  formatter={(v: number | string) => [`${v}%`, 'Score']}
                  labelFormatter={(label) => `Assessment ${label}`}
                  contentStyle={{ borderRadius: 16, border: '1px solid #eee', fontWeight: 700, fontSize: 12 }}
                />
                <Line type="monotone" dataKey="score" stroke="#00247D" strokeWidth={3} dot={{ r: 4, fill: '#00247D' }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="py-10 text-center text-neutral-400">
            <AlertCircle size={36} className="mx-auto mb-3 opacity-20" />
            <p className="font-bold text-sm">Complete two or more quizzes or graded homework to unlock your trend chart.</p>
          </div>
        )}
        {weakTopics.length > 0 && (
          <div className="mt-4 pt-5 border-t border-neutral-100 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">Weak topics to revise:</span>
            {weakTopics.map(([topic, n]) => (
              <span key={topic} className="px-3 py-1 bg-red-50 text-red-500 text-[10px] font-black uppercase tracking-widest rounded-full">
                {topic}{n > 1 ? ` ×${n}` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* Lessons List */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-black text-neutral-900 tracking-tight">Recent Lessons</h3>
          </div>

          <div className="space-y-4">
            {lessons.loading ? (
              <Loading />
            ) : lessons.items.length > 0 ? lessons.items.slice(0, 5).map((lesson) => (
              <div
                key={lesson.id}
                className="bg-white p-6 rounded-[2rem] border border-neutral-100 shadow-sm hover:shadow-md transition-all group flex items-center justify-between"
              >
                <div className="flex items-center space-x-6 min-w-0">
                  <div className="bg-neutral-100 p-4 rounded-2xl text-neutral-400 group-hover:bg-primary/10 group-hover:text-primary transition-all">
                    <BookOpen size={24} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center space-x-3 mb-1">
                      <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">
                        {lesson.subject}
                      </span>
                      <span className="text-xs font-bold text-neutral-400">by {lesson.teacherName || 'Teacher'}</span>
                    </div>
                    <h4 className="font-black text-neutral-900 text-lg truncate">{lesson.title}</h4>
                  </div>
                </div>
                <ChevronRight size={24} className="text-neutral-300 shrink-0" />
              </div>
            )) : (
              <div className="p-20 text-center bg-white rounded-[3rem] border border-neutral-100 text-neutral-400">
                <AlertCircle size={48} className="mx-auto mb-4 opacity-20" />
                <p className="font-bold">No lessons available yet.</p>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar: Doubt Q&A + Upcoming Tasks */}
        <div className="space-y-10">
          {/* Doubt Q&A thread */}
          <div className="bg-neutral-900 text-white p-8 rounded-[3rem] shadow-xl relative overflow-hidden">
            <div className="relative z-10">
              <h3 className="text-xl font-black tracking-tight mb-2">Ask a Doubt</h3>
              <p className="text-neutral-400 text-sm mb-6">Stuck on something? Post it and a tutor replies here.</p>

              <div className="space-y-4">
                <select
                  value={doubtSubject}
                  onChange={(e) => setDoubtSubject(e.target.value)}
                  className="w-full bg-white/10 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  {SUBJECTS.map((s) => <option key={s} className="text-neutral-900">{s}</option>)}
                </select>
                <textarea
                  rows={3}
                  value={doubtText}
                  onChange={(e) => setDoubtText(e.target.value)}
                  placeholder="Type your question…"
                  className="w-full bg-white/10 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-neutral-500 outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed"
                />
                <button
                  onClick={askDoubt}
                  disabled={posting || !doubtText.trim()}
                  className="btn-primary px-6 py-3 text-sm w-full flex items-center justify-center gap-2 disabled:opacity-40"
                >
                  {posting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  Post Doubt
                </button>

                {doubts.items.length > 0 && (
                  <div className="space-y-3 pt-2">
                    {doubts.items.slice(0, 4).map((d) => (
                      <div key={d.id} className="bg-white/5 p-4 rounded-2xl border border-white/10">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs font-black uppercase tracking-widest text-primary">{d.subject}</p>
                          <StatusBadge status={d.answer ? 'answered' : 'open'} className="!bg-transparent !text-current border border-white/20" />
                        </div>
                        <p className="text-sm text-neutral-200 font-medium mb-2">{d.question}</p>
                        {d.answer ? (
                          <div className="bg-green-500/10 border border-green-400/20 rounded-xl p-3">
                            <p className="text-[10px] font-black uppercase tracking-widest text-green-300 mb-1">{d.answeredByName || 'Tutor'}</p>
                            <p className="text-sm text-green-100 font-medium">{d.answer}</p>
                          </div>
                        ) : (
                          <p className="text-xs text-neutral-500 italic">Awaiting a tutor's reply…</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="absolute -bottom-10 -right-10 w-40 h-40 bg-primary/20 rounded-full blur-3xl"></div>
          </div>

          {/* Upcoming tasks — real homework */}
          <div className="bg-white p-8 rounded-[3rem] border border-neutral-100 shadow-sm">
            <h3 className="text-xl font-black text-neutral-900 tracking-tight mb-6">Upcoming Tasks</h3>
            <div className="space-y-6">
              {upcomingTasks.length > 0 ? upcomingTasks.map((h) => {
                const overdue = h.dueDate.seconds * 1000 < Date.now();
                return (
                  <div key={h.id} className="flex items-center space-x-4">
                    <div className={`w-2 h-10 rounded-full ${overdue ? 'bg-red-500' : h.dueDate.seconds * 1000 < Date.now() + 2 * 86400000 ? 'bg-orange-500' : 'bg-green-500'}`}></div>
                    <div className="min-w-0">
                      <p className="font-bold text-neutral-900 text-sm truncate">{h.title}</p>
                      <p className="text-xs text-neutral-400">{h.subject} · due {fmtDate(h.dueDate)}</p>
                    </div>
                  </div>
                );
              }) : (
                <div className="flex items-center gap-3 text-neutral-300">
                  <FileText size={20} />
                  <p className="text-sm font-bold">Nothing pending — well done!</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentPortal;
