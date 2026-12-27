import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Video,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { collection, query, orderBy } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { fmtDate, fmtTime } from '../lib/format';
import { useLiveQuery, StatusBadge, Loading, ErrorPanel, EmptyState } from './ui';
import { SessionRecord, Attendance } from '../types';
import { amsApi, amsStatusMeta, useAmsResource } from '../services/amsApi';

const StudentTimetable: React.FC = () => {
  const uid = auth.currentUser?.uid ?? '';
  const [range, setRange] = useState<'upcoming' | 'past' | 'all'>('upcoming');

  // All sessions mentioning this student (staff schedule assigns studentIds).
  const sessions = useLiveQuery<SessionRecord>(
    () => query(collection(db, 'sessions'), orderBy('date', 'desc')),
    []
  );

  // AMS attendance summary (badge + rates, read-only, cached/offline-safe).
  const ams = useAmsResource(() => amsApi.attendance(), []);

  const mySessions = useMemo(
    () => sessions.items.filter((s) => (s.studentIds ?? []).includes(uid)),
    [sessions.items, uid]
  );

  const now = Date.now();
  const rows = useMemo(() => {
    const sorted = [...mySessions].sort((a, b) => b.date.seconds - a.date.seconds);
    if (range === 'upcoming') return sorted.filter((s) => s.date.seconds * 1000 >= now - 3600_000);
    if (range === 'past') return sorted.filter((s) => s.date.seconds * 1000 < now - 3600_000);
    return sorted;
  }, [mySessions, range, now]);

  // Local attendance from session records.
  const localAttendance = useMemo(() => {
    const counts: Record<Attendance, number> = { present: 0, absent: 0, late: 0, excused: 0 };
    mySessions.forEach((s) => {
      const mark = s.attendance?.[uid] as Attendance | undefined;
      if (mark) counts[mark]++;
    });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { counts, total, ratePct: total ? Math.round(((counts.present + counts.late) / total) * 100) : null };
  }, [mySessions, uid]);

  const badge = amsStatusMeta(ams.status, ams.isDemo);
  const myAms = ams.data.find((a) => a.studentId === uid);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">Timetable & Attendance</h1>
        <p className="text-neutral-500 font-medium">Your class schedule with live class links, plus attendance history.</p>
      </div>

      {/* attendance summary strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-[2.5rem] border border-neutral-100 shadow-sm md:col-span-2 flex items-center gap-6">
          <div className="bg-green-50 text-green-600 p-4 rounded-2xl">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-1">Centre Attendance</p>
            <p className="text-3xl font-black text-neutral-900">
              {localAttendance.ratePct != null ? `${localAttendance.ratePct}%` : '—'}
              <span className="text-sm text-neutral-400 font-bold ml-2">
                {localAttendance.total} session{localAttendance.total === 1 ? '' : 's'} recorded
              </span>
            </p>
          </div>
        </div>
        {(['present', 'late', 'absent'] as Attendance[]).map((mark) => (
          <div key={mark} className="bg-white p-6 rounded-[2.5rem] border border-neutral-100 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-2xl ${mark === 'present' ? 'bg-green-50 text-green-600' : mark === 'late' ? 'bg-orange-50 text-orange-600' : 'bg-red-50 text-red-600'}`}>
              {mark === 'present' ? <CheckCircle2 size={20} /> : mark === 'late' ? <Clock size={20} /> : <XCircle size={20} />}
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">{mark}</p>
              <p className="text-2xl font-black text-neutral-900">{localAttendance.counts[mark]}</p>
            </div>
          </div>
        ))}
      </div>

      {/* AMS attendance summary */}
      <div className="bg-white p-6 md:p-8 rounded-[2.5rem] border border-neutral-100 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <h3 className="text-lg font-black text-neutral-900 tracking-tight flex items-center gap-2">
            <CalendarDays size={20} className="text-primary" /> AMS Attendance
          </h3>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest ${badge.cls}`}>
              <span className={`w-2 h-2 rounded-full ${badge.dot}`} />
              {badge.label}
            </span>
            <button
              onClick={ams.retry}
              disabled={ams.loading}
              className="p-2 text-neutral-400 hover:text-primary hover:bg-primary/5 rounded-xl transition-all"
              title="Retry AMS sync"
              aria-label="Retry AMS sync"
            >
              <RefreshCw size={16} className={ams.loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
        {ams.loading ? (
          <div className="space-y-2">
            <div className="h-10 animate-pulse rounded-2xl bg-neutral-100" />
            <div className="h-10 animate-pulse rounded-2xl bg-neutral-100" />
          </div>
        ) : myAms ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[
              { label: 'Rate', value: `${myAms.ratePct}%` },
              { label: 'Present', value: myAms.present },
              { label: 'Late', value: myAms.late },
              { label: 'Absent', value: myAms.absent },
              { label: 'Total', value: myAms.totalSessions },
            ].map((s) => (
              <div key={s.label} className="bg-neutral-50 rounded-2xl p-4 text-center">
                <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-1">{s.label}</p>
                <p className="text-xl font-black text-neutral-900">{s.value}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm font-bold text-neutral-400">
            {ams.error && <AlertTriangle size={16} className="text-amber-500 shrink-0" />}
            No AMS attendance record linked to your account yet.
          </div>
        )}
      </div>

      {/* session list */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="bg-white border border-neutral-200 p-1.5 rounded-2xl flex items-center gap-1">
          {(['upcoming', 'past', 'all'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                range === r ? 'bg-primary text-white shadow-md' : 'text-neutral-400 hover:text-neutral-600'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <span className="text-xs font-bold text-neutral-400">{rows.length} session{rows.length === 1 ? '' : 's'}</span>
      </div>

      {sessions.loading ? (
        <Loading />
      ) : sessions.error ? (
        <ErrorPanel message={sessions.error} />
      ) : rows.length > 0 ? (
        <div className="space-y-4">
          {rows.map((s) => {
            const upcoming = s.date.seconds * 1000 >= now - 3600_000;
            const myMark = s.attendance?.[uid] as Attendance | undefined;
            return (
              <div key={s.id} className="bg-white p-6 md:p-8 rounded-[2.5rem] border border-neutral-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="flex items-center gap-6 min-w-0">
                  <div className={`p-4 rounded-2xl shrink-0 ${upcoming ? 'bg-primary/10 text-primary' : 'bg-neutral-100 text-neutral-400'}`}>
                    <CalendarDays size={24} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-black uppercase tracking-widest rounded-full">{s.subject}</span>
                      <span className="px-3 py-1 bg-neutral-100 text-neutral-500 text-[10px] font-black uppercase tracking-widest rounded-full inline-flex items-center gap-1">
                        {s.mode === 'online' ? <><Video size={11} /> online</> : <><MapPin size={11} /> centre</>}
                      </span>
                      {s.status !== 'scheduled' && <StatusBadge status={s.status} />}
                      {myMark && <StatusBadge status={myMark} />}
                    </div>
                    <h4 className="font-black text-neutral-900 text-lg truncate">{s.title}</h4>
                    <p className="text-xs text-neutral-400 font-bold">
                      {fmtDate(s.date)} · {fmtTime(s.date)} · {s.durationMins} mins · with {s.tutorName}
                    </p>
                  </div>
                </div>
                {upcoming && s.status === 'scheduled' && s.meetingLink && (
                  <a
                    href={s.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary px-6 py-3 text-sm font-bold shadow-lg shadow-primary/20 flex items-center gap-2 shrink-0"
                  >
                    <Video size={16} /> Join Live Class
                  </a>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-[3rem] border border-neutral-100">
          <EmptyState
            message={range === 'upcoming' ? 'No upcoming sessions.' : range === 'past' ? 'No past sessions yet.' : 'No sessions scheduled yet.'}
            hint="Your tutor adds classes to the schedule — they appear here automatically."
          />
        </div>
      )}
    </div>
  );
};

export default StudentTimetable;
