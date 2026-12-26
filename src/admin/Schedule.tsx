import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Pencil,
  Trash2,
  Plus,
  Video,
  MapPin,
  CheckCircle,
  XCircle,
  Clock,
} from 'lucide-react';
import {
  collection,
  query,
  orderBy,
  where,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db, auth } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../lib/audit';
import { fmtDate, fmtTime, fmtDateTime } from '../lib/format';
import {
  useLiveQuery,
  PageHeader,
  StatusBadge,
  Modal,
  EmptyState,
  Loading,
  ErrorPanel,
  Flash,
  useFlash,
  Field,
  inputCls,
  selectCls,
  SUBJECTS,
  YEAR_GROUPS,
} from './ui';
import { SessionRecord, Attendance, SessionMode } from '../types';

interface FormState {
  title: string;
  tutorId: string;
  tutorName: string;
  subject: string;
  dateValue: string;
  durationMins: number;
  mode: SessionMode;
  meetingLink: string;
  studentIds: string[];
  repeatWeeks: number;
}

const Schedule: React.FC<{ scope?: 'admin' | 'teacher' }> = ({ scope = 'admin' }) => {
  const { user } = useAuth();
  const [weekFilter, setWeekFilter] = useState<'this' | 'next' | 'all'>('this');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SessionRecord | null>(null);
  const [attendanceFor, setAttendanceFor] = useState<SessionRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [flash, flashMsg] = useFlash();
  const [searchParams] = useSearchParams();

  const isTeacherScope = scope === 'teacher';

  const sessions = useLiveQuery<SessionRecord>(
    () =>
      isTeacherScope
        ? query(collection(db, 'sessions'), where('tutorId', '==', user?.uid ?? ''), orderBy('date', 'asc'))
        : query(collection(db, 'sessions'), orderBy('date', 'asc')),
    [isTeacherScope, user?.uid]
  );

  const teachers = useLiveQuery<{ id: string; email: string; displayName: string }>(
    () => query(collection(db, 'users'), where('role', '==', 'teacher')),
    []
  );

  const students = useLiveQuery<{ id: string; name: string; yearGroup: string; status: string }>(
    () => query(collection(db, 'students'), orderBy('name', 'asc')),
    []
  );

  const [form, setForm] = useState<FormState>({
    title: '',
    tutorId: '',
    tutorName: '',
    subject: 'Maths',
    dateValue: '',
    durationMins: 60,
    mode: 'centre',
    meetingLink: '',
    studentIds: [],
    repeatWeeks: 1,
  });

  React.useEffect(() => {
    if (searchParams.get('new') === '1' && !isTeacherScope) openCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openCreate = () => {
    setEditing(null);
    const d = new Date();
    d.setDate(d.getDate() + 1);
    setForm({
      title: '',
      tutorId: isTeacherScope ? user?.uid ?? '' : '',
      tutorName: isTeacherScope ? user?.displayName || user?.email || 'Me' : '',
      subject: 'Maths',
      dateValue: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T16:00`,
      durationMins: 60,
      mode: 'centre',
      meetingLink: '',
      studentIds: [],
      repeatWeeks: 1,
    });
    setModalOpen(true);
  };

  const openEdit = (s: SessionRecord) => {
    setEditing(s);
    const d = s.date?.seconds ? new Date(s.date.seconds * 1000) : new Date();
    setForm({
      title: s.title,
      tutorId: s.tutorId,
      tutorName: s.tutorName,
      subject: s.subject,
      dateValue: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      durationMins: s.durationMins,
      mode: s.mode,
      meetingLink: s.meetingLink ?? '',
      studentIds: s.studentIds ?? [],
      repeatWeeks: 1,
    });
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekEnd = startOfToday + 7 * 86400000;
    const twoWeeksEnd = startOfToday + 14 * 86400000;
    return sessions.items.filter((s) => {
      const t = (s.date?.seconds ?? 0) * 1000;
      if (t < startOfToday - 86400000 * 30) return false; // hide >30 days past
      if (weekFilter === 'this') return t < weekEnd;
      if (weekFilter === 'next') return t >= weekEnd && t < twoWeeksEnd;
      return true;
    });
  }, [sessions.items, weekFilter]);

  const toggleStudent = (id: string) =>
    setForm((f) => ({
      ...f,
      studentIds: f.studentIds.includes(id) ? f.studentIds.filter((x) => x !== id) : [...f.studentIds, id],
    }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.dateValue) {
      flashMsg('Pick a date and time.');
      return;
    }
    setSaving(true);
    try {
      const chosenStudents = students.items.filter((s) => form.studentIds.includes(s.id));
      const base = {
        title: form.title.trim() || `${form.subject} — ${chosenStudents.map((s) => s.name).slice(0, 2).join(', ') || 'Session'}`,
        studentIds: form.studentIds,
        studentNames: chosenStudents.map((s) => s.name),
        tutorId: form.tutorId || user?.uid || '',
        tutorName: form.tutorName || (isTeacherScope ? user?.displayName || user?.email || 'Me' : 'Unassigned'),
        subject: form.subject,
        durationMins: Number(form.durationMins) || 60,
        mode: form.mode,
        meetingLink: form.mode === 'online' ? form.meetingLink.trim() : '',
        status: 'scheduled' as const,
        attendance: editing?.attendance ?? {},
      };

      if (editing) {
        await setDoc(
          doc(db, 'sessions', editing.id),
          { ...base, date: Timestamp.fromDate(new Date(form.dateValue)) },
          { merge: true }
        );
        await logAudit('session.updated', 'sessions', editing.id, `${base.title} rescheduled`);
        flashMsg('Session updated');
      } else {
        const weeks = Math.max(1, Math.min(24, Number(form.repeatWeeks) || 1));
        const start = new Date(form.dateValue);
        for (let w = 0; w < weeks; w++) {
          const d = new Date(start.getTime() + w * 7 * 86400000);
          await setDoc(doc(db, 'sessions', `ses-${Date.now().toString(36)}-${w}`), {
            ...base,
            date: Timestamp.fromDate(d),
            createdAt: serverTimestamp(),
          });
        }
        await logAudit('session.created', 'sessions', undefined, `${base.title}${weeks > 1 ? ` × ${weeks} weeks` : ''}`);
        flashMsg(weeks > 1 ? `${weeks} recurring sessions created` : 'Session created');
      }
      setModalOpen(false);
    } catch (err) {
      flashMsg(`Save failed: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (s: SessionRecord, status: SessionRecord['status']) => {
    try {
      await updateDoc(doc(db, 'sessions', s.id), { status });
      await logAudit('session.status_change', 'sessions', s.id, `${s.title} → ${status}`);
      flashMsg(`Session marked ${status}`);
    } catch (err) {
      flashMsg(`Update failed: ${(err as Error).message}`);
    }
  };

  const remove = async (s: SessionRecord) => {
    if (!window.confirm(`Delete "${s.title}"?`)) return;
    try {
      await deleteDoc(doc(db, 'sessions', s.id));
      await logAudit('session.deleted', 'sessions', s.id, `deleted ${s.title}`);
      flashMsg('Session deleted');
    } catch (err) {
      flashMsg(`Delete failed: ${(err as Error).message}`);
    }
  };

  const markAttendance = async (sessionId: string, studentId: string, value: Attendance) => {
    try {
      await updateDoc(doc(db, 'sessions', sessionId), { [`attendance.${studentId}`]: value });
    } catch (err) {
      flashMsg(`Attendance failed: ${(err as Error).message}`);
    }
  };

  const attendanceOptions: Attendance[] = ['present', 'absent', 'late', 'excused'];

  return (
    <div className="space-y-8">
      <PageHeader
        title={isTeacherScope ? 'My Sessions' : 'Schedule & Timetable'}
        subtitle={isTeacherScope ? 'Your upcoming classes, with attendance marking.' : 'Recurring classes, online links and attendance.'}
      >
        <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1">
          {(['this', 'next', 'all'] as const).map((w) => (
            <button
              key={w}
              onClick={() => setWeekFilter(w)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                weekFilter === w ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
              }`}
            >
              {w === 'this' ? 'This week' : w === 'next' ? 'Next week' : 'All'}
            </button>
          ))}
        </div>
        <button onClick={openCreate} className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20 flex items-center space-x-2">
          <Plus size={16} />
          <span>Book Session</span>
        </button>
      </PageHeader>

      <Flash message={flash} />

      {sessions.loading ? (
        <Loading />
      ) : sessions.error ? (
        <ErrorPanel message={sessions.error} />
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm">
          <EmptyState
            message="No sessions in this window."
            hint="Use “Book Session” to timetable a class — set weekly repeat for recurring lessons."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filtered.map((s) => (
            <div key={s.id} className="bg-white rounded-[2.5rem] border border-neutral-100 shadow-sm p-7 flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-3 mb-1.5">
                    <StatusBadge status={s.status} />
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-neutral-400">
                      {s.mode === 'online' ? <Video size={12} /> : <MapPin size={12} />}
                      {s.mode}
                    </span>
                  </div>
                  <h3 className="font-black text-neutral-900 leading-snug">{s.title}</h3>
                  <p className="text-xs text-neutral-500 font-bold mt-1">{s.tutorName} · {s.durationMins} min</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-black text-neutral-400 uppercase tracking-widest">{fmtDate(s.date)}</p>
                  <p className="text-lg font-black text-primary">{fmtTime(s.date)}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(s.studentNames ?? []).map((n, i) => {
                  const sid = s.studentIds?.[i];
                  const att = s.attendance?.[sid];
                  return (
                    <span
                      key={`${sid}-${i}`}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${
                        att === 'present' ? 'bg-green-50 text-green-600' :
                        att === 'absent' ? 'bg-red-50 text-red-600' :
                        att === 'late' ? 'bg-orange-50 text-orange-600' :
                        'bg-neutral-100 text-neutral-500'
                      }`}
                    >
                      {n}{att ? ` · ${att}` : ''}
                    </span>
                  );
                })}
                {(s.studentNames ?? []).length === 0 && <span className="text-xs text-neutral-400">No students assigned</span>}
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-100">
                <div className="flex items-center gap-2">
                  {s.status === 'scheduled' && (
                    <>
                      <button
                        onClick={() => setAttendanceFor(s)}
                        className="px-4 py-2 rounded-xl bg-primary/5 text-primary text-[10px] font-black uppercase tracking-widest hover:bg-primary/10 transition-all"
                      >
                        Attendance
                      </button>
                      <button
                        onClick={() => setStatus(s, 'completed')}
                        className="px-4 py-2 rounded-xl bg-green-50 text-green-600 text-[10px] font-black uppercase tracking-widest hover:bg-green-100 transition-all inline-flex items-center gap-1"
                      >
                        <CheckCircle size={12} /> Done
                      </button>
                      <button
                        onClick={() => setStatus(s, 'cancelled')}
                        className="px-4 py-2 rounded-xl bg-neutral-100 text-neutral-500 text-[10px] font-black uppercase tracking-widest hover:bg-red-50 hover:text-red-500 transition-all inline-flex items-center gap-1"
                      >
                        <XCircle size={12} /> Cancel
                      </button>
                    </>
                  )}
                  {s.mode === 'online' && s.meetingLink && (
                    <a href={s.meetingLink} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-xl bg-brand-orange/10 text-brand-orange text-[10px] font-black uppercase tracking-widest hover:bg-brand-orange/20 transition-all inline-flex items-center gap-1">
                      <Video size={12} /> Join
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(s)} className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-all" aria-label="Edit session">
                    <Pencil size={17} />
                  </button>
                  <button onClick={() => remove(s)} className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" aria-label="Delete session">
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Session' : 'Book a Session'}
        subtitle="Timetable a class — repeat weekly for recurring lessons."
        wide
      >
        <form onSubmit={save} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Field label="Title (optional — auto if blank)">
              <input maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. KS2 Maths — Saturday group" />
            </Field>
            <Field label="Subject">
              <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={selectCls}>
                {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Date & Time">
              <input type="datetime-local" required value={form.dateValue} onChange={(e) => setForm({ ...form, dateValue: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Duration (minutes)">
              <input type="number" min={30} max={180} step={15} value={form.durationMins} onChange={(e) => setForm({ ...form, durationMins: Number(e.target.value) })} className={inputCls} />
            </Field>
            {!isTeacherScope && (
              <Field label="Tutor">
                <select
                  required
                  value={form.tutorId}
                  onChange={(e) => {
                    const t = teachers.items.find((x) => x.id === e.target.value);
                    setForm({ ...form, tutorId: e.target.value, tutorName: t?.displayName || t?.email || '' });
                  }}
                  className={selectCls}
                >
                  <option value="">Select a tutor…</option>
                  {teachers.items.map((t) => (
                    <option key={t.id} value={t.id}>{t.displayName || t.email}</option>
                  ))}
                  {teachers.items.length === 0 && <option value={user?.uid ?? ''}>Me (no teacher accounts yet)</option>}
                </select>
              </Field>
            )}
            <Field label="Mode">
              <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as SessionMode })} className={selectCls}>
                <option value="centre">At the centre</option>
                <option value="online">Online</option>
              </select>
            </Field>
            {form.mode === 'online' && (
              <Field label="Meeting link (Zoom / Teams / Meet)" className="md:col-span-2">
                <input type="url" value={form.meetingLink} onChange={(e) => setForm({ ...form, meetingLink: e.target.value })} className={inputCls} placeholder="https://zoom.us/j/…" />
              </Field>
            )}
            {!editing && (
              <Field label="Repeat weekly for (weeks)">
                <input type="number" min={1} max={24} value={form.repeatWeeks} onChange={(e) => setForm({ ...form, repeatWeeks: Number(e.target.value) })} className={inputCls} />
              </Field>
            )}
          </div>

          <Field label="Students (tap to toggle)">
            {students.loading ? (
              <Loading />
            ) : students.items.length === 0 ? (
              <p className="text-sm text-neutral-400">No student records yet — add students first.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {students.items
                  .filter((s) => s.status !== 'alumni')
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleStudent(s.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                        form.studentIds.includes(s.id) ? 'bg-primary text-white border-primary' : 'bg-neutral-50 text-neutral-600 border-neutral-100 hover:bg-neutral-100'
                      }`}
                    >
                      {s.name} · {s.yearGroup}
                    </button>
                  ))}
              </div>
            )}
          </Field>

          <div className="flex justify-end gap-3 pt-2 border-t border-neutral-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-6 py-3 text-sm font-bold text-neutral-500 hover:bg-neutral-100 rounded-2xl transition-all">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary px-8 py-3 text-sm">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Book Session'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Attendance modal */}
      <Modal
        open={!!attendanceFor}
        onClose={() => setAttendanceFor(null)}
        title={attendanceFor ? `Attendance — ${attendanceFor.title}` : ''}
        subtitle={attendanceFor ? fmtDateTime(attendanceFor.date) : ''}
      >
        {attendanceFor && (
          <div className="space-y-4">
            {(attendanceFor.studentIds ?? []).map((sid, i) => {
              const name = attendanceFor.studentNames?.[i] ?? 'Student';
              const current = attendanceFor.attendance?.[sid];
              return (
                <div key={sid} className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-neutral-50 border border-neutral-100">
                  <p className="font-bold text-neutral-800 text-sm">{name}</p>
                  <div className="flex items-center gap-1.5">
                    {attendanceOptions.map((opt) => (
                      <button
                        key={opt}
                        onClick={() => {
                          markAttendance(attendanceFor.id, sid, opt);
                          setAttendanceFor({
                            ...attendanceFor,
                            attendance: { ...attendanceFor.attendance, [sid]: opt },
                          });
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                          current === opt
                            ? opt === 'present' ? 'bg-green-500 text-white' :
                              opt === 'absent' ? 'bg-red-500 text-white' :
                              opt === 'late' ? 'bg-orange-500 text-white' : 'bg-neutral-600 text-white'
                            : 'bg-white text-neutral-400 border border-neutral-200 hover:bg-neutral-100'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <div className="flex justify-end pt-2">
              <button onClick={() => setAttendanceFor(null)} className="btn-primary px-8 py-3 text-sm">
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Schedule;
