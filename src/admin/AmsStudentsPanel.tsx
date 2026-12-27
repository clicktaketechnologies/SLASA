// ============================================================
// AMS Records panel — read-only view of student records pulled
// from the external AMS (ams.clicktaketech.com/slasa).
//
// • Skeletons while syncing, error banner + retry when degraded
// • "Synced with AMS" / "Cached / AMS offline" / demo badge
// • Local CMS/academic records are NEVER touched by this panel
// ============================================================
import React, { useMemo, useState } from 'react';
import { Search, RefreshCw, ChevronDown, AlertTriangle, ExternalLink, Download } from 'lucide-react';
import { amsApi, amsStatusMeta, useAmsResource } from '../services/amsApi';
import { exportCsv, fmtMoney } from '../lib/format';
import { DataTableCard, EmptyState, SkeletonRows, StatusBadge } from './ui';
import type { AmsAttendanceSummary, AmsEnrollment, AmsInvoice, AmsStudent } from '../types';

/** Shape served by amsApi.snapshot(). */
interface AmsResourceData {
  students: AmsStudent[];
  enrollments: AmsEnrollment[];
  attendance: AmsAttendanceSummary[];
  invoices: AmsInvoice[];
}

const AmsStudentsPanel: React.FC = () => {
  const ams = useAmsResource(
    () => amsApi.snapshot(),
    [],
    { students: [], enrollments: [], attendance: [], invoices: [] }
  );
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  // Defensive defaults: the panel must render through the very first
  // frame (before the AMS snapshot resolves) without crashing.
  const {
    students = [],
    enrollments = [],
    attendance = [],
    invoices = [],
  } = (ams.data ?? {}) as Partial<AmsResourceData>;

  const stages = useMemo(() => Array.from(new Set(students.map((s) => s.keyStage))).sort(), [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (stageFilter !== 'all' && s.keyStage !== stageFilter) return false;
      if (!q) return true;
      return [s.name, s.email, s.guardianName, s.yearGroup].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [students, search, stageFilter]);

  const badge = amsStatusMeta(ams.status, ams.isDemo);

  const stats = useMemo(() => {
    const outstanding = invoices
      .filter((i) => i.status !== 'paid')
      .reduce((acc, i) => acc + i.amount, 0);
    const avgAttendance = attendance.length
      ? Math.round(attendance.reduce((acc, a) => acc + a.ratePct, 0) / attendance.length)
      : null;
    return { outstanding, avgAttendance, overdue: invoices.filter((i) => i.status === 'overdue').length };
  }, [invoices, attendance]);

  const exportAms = () =>
    exportCsv(
      `slasa-ams-students-${new Date().toISOString().slice(0, 10)}.csv`,
      ['AMS ID', 'Name', 'Email', 'Phone', 'Year', 'Key Stage', 'Status', 'Guardian', 'Guardian Phone'],
      filtered.map((s) => [s.id, s.name, s.email, s.phone, s.yearGroup, s.keyStage, s.status, s.guardianName, s.guardianPhone])
    );

  const rowFor = (s: AmsStudent) => {
    const enr = enrollments.filter((e) => e.studentId === s.id);
    const att = attendance.find((a) => a.studentId === s.id);
    const invs = invoices.filter((i) => i.studentId === s.id);
    const owed = invs.filter((i) => i.status !== 'paid');
    const latest = invs[0];
    return { enr, att, invs, owed, latest };
  };

  return (
    <div className="space-y-6">
      {/* sync header */}
      <div className="bg-white border border-neutral-100 rounded-[2.5rem] p-6 md:p-8 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex flex-col gap-1">
            <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] font-black uppercase tracking-widest w-fit ${badge.cls}`}>
              <span className={`w-2 h-2 rounded-full ${badge.dot}`} />
              {badge.label}
            </span>
            <p className="text-xs text-neutral-400 font-bold">
              {ams.lastSyncedAt
                ? `Last synced ${new Date(ams.lastSyncedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                : 'Not synced yet'}
              {' · '}read-only — local records are never overwritten
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={exportAms}
            disabled={filtered.length === 0}
            className="px-4 py-2.5 rounded-xl border border-neutral-200 text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center gap-2 disabled:opacity-40"
          >
            <Download size={15} /> Export CSV
          </button>
          <button
            onClick={ams.retry}
            disabled={ams.loading}
            className="btn-primary px-5 py-2.5 text-sm flex items-center gap-2"
          >
            <RefreshCw size={15} className={ams.loading ? 'animate-spin' : ''} />
            {ams.loading ? 'Syncing…' : 'Retry Sync'}
          </button>
        </div>
      </div>

      {/* error banner */}
      {ams.error && !ams.loading && (
        <div className="bg-amber-50 border border-amber-100 text-amber-700 p-5 rounded-2xl text-sm font-bold flex items-start gap-3">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <span>
            {ams.isDemo
              ? 'The AMS endpoint is unreachable right now, so demo records are shown below.'
              : 'The AMS endpoint is unreachable — showing the last cached snapshot below.'}
            {' '}CMS and academic records on this site are unaffected.
          </span>
        </div>
      )}

      {/* summary chips */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: 'AMS Students', value: students.length },
          { label: 'Avg Attendance', value: stats.avgAttendance != null ? `${stats.avgAttendance}%` : '—' },
          { label: 'Overdue Invoices', value: stats.overdue },
          { label: 'Outstanding Fees', value: stats.outstanding ? fmtMoney(stats.outstanding) : '£0' },
        ].map((c) => (
          <div key={c.label} className="bg-white p-5 rounded-3xl border border-neutral-100 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-1">{c.label}</p>
            {ams.loading ? <div className="h-7 w-20 animate-pulse rounded-xl bg-neutral-100" /> : <p className="text-2xl font-black text-neutral-900">{c.value}</p>}
          </div>
        ))}
      </div>

      {/* search + filter */}
      <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search AMS students…"
            className="w-full bg-white border border-neutral-200 rounded-2xl pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 transition-all"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {['all', ...stages].map((s) => (
            <button
              key={s}
              onClick={() => setStageFilter(s)}
              className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                stageFilter === s ? 'bg-primary text-white shadow-md' : 'bg-white border border-neutral-200 text-neutral-400 hover:text-neutral-600'
              }`}
            >
              {s === 'all' ? 'All Stages' : s}
            </button>
          ))}
        </div>
      </div>

      {/* table */}
      <DataTableCard>
        {ams.loading ? (
          <div className="p-8">
            <SkeletonRows rows={5} />
            <p className="text-center text-xs font-bold text-neutral-300 uppercase tracking-widest mt-4">Syncing with AMS…</p>
          </div>
        ) : filtered.length > 0 ? (
          <div className="divide-y divide-neutral-100">
            {filtered.map((s) => {
              const { enr, att, invs, owed, latest } = rowFor(s);
              const isOpen = expanded === s.id;
              return (
                <div key={s.id}>
                  <button
                    onClick={() => setExpanded(isOpen ? null : s.id)}
                    className="w-full text-left p-6 md:px-8 hover:bg-neutral-50 transition-all grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 md:items-center"
                  >
                    <div className="md:col-span-3 flex items-center space-x-4 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-secondary/10 flex items-center justify-center font-black text-secondary shrink-0">
                        {(s.name || '?').charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-neutral-900 truncate">{s.name}</p>
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-widest">{s.yearGroup} · {s.keyStage} · {s.id}</p>
                      </div>
                    </div>
                    <div className="md:col-span-3">
                      <p className="text-sm font-bold text-neutral-700">{s.guardianName || '—'}</p>
                      <p className="text-xs text-neutral-400 font-medium">{s.guardianPhone || s.phone || s.email || '—'}</p>
                    </div>
                    <div className="md:col-span-2">
                      <p className="text-xs font-black text-neutral-400 uppercase tracking-widest mb-1">Courses / Batches</p>
                      <p className="text-sm font-bold text-neutral-700">
                        {enr.length ? `${enr.length} enrolled` : 'None'}
                        {enr.length > 0 && <span className="text-neutral-400 font-medium"> · avg {Math.round(enr.reduce((a, e) => a + e.progressPct, 0) / enr.length)}%</span>}
                      </p>
                    </div>
                    <div className="md:col-span-2">
                      <p className="text-xs font-black text-neutral-400 uppercase tracking-widest mb-1">Attendance</p>
                      <p className={`text-sm font-black ${att ? (att.ratePct >= 90 ? 'text-green-600' : att.ratePct >= 75 ? 'text-orange-500' : 'text-red-500') : 'text-neutral-300'}`}>
                        {att ? `${att.ratePct}%` : '—'}
                      </p>
                    </div>
                    <div className="md:col-span-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-neutral-400 uppercase tracking-widest mb-1">Fees</p>
                        {latest ? (
                          <div className="flex items-center gap-2">
                            <StatusBadge status={latest.status === 'overdue' ? 'overdue' : latest.status} />
                            {owed.length > 0 && <span className="text-xs font-black text-neutral-500">{fmtMoney(owed.reduce((a, i) => a + i.amount, 0))} due</span>}
                          </div>
                        ) : (
                          <span className="text-sm text-neutral-300 font-bold">—</span>
                        )}
                      </div>
                      <ChevronDown size={18} className={`text-neutral-300 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="bg-neutral-50/70 px-6 md:px-8 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6 border-t border-neutral-100">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-3">Enrolled courses & batches</p>
                        <div className="space-y-2">
                          {enr.length ? enr.map((e) => (
                            <div key={e.id} className="bg-white rounded-2xl p-3 border border-neutral-100">
                              <p className="text-sm font-black text-neutral-800">{e.courseTitle}</p>
                              <p className="text-xs text-neutral-400 font-bold">{e.subject} · batch {e.batch}</p>
                              <div className="mt-2 h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                                <div className="h-full bg-primary rounded-full" style={{ width: `${e.progressPct}%` }} />
                              </div>
                              <p className="text-[10px] font-black text-primary mt-1">{e.progressPct}% complete</p>
                            </div>
                          )) : <p className="text-sm text-neutral-400 font-bold">No AMS enrollments.</p>}
                        </div>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-3">Attendance summary</p>
                        {att ? (
                          <div className="grid grid-cols-2 gap-2">
                            {[
                              { label: 'Present', value: att.present, cls: 'text-green-600' },
                              { label: 'Late', value: att.late, cls: 'text-orange-500' },
                              { label: 'Absent', value: att.absent, cls: 'text-red-500' },
                              { label: 'Total', value: att.totalSessions, cls: 'text-neutral-700' },
                            ].map((r) => (
                              <div key={r.label} className="bg-white rounded-2xl p-3 border border-neutral-100 text-center">
                                <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">{r.label}</p>
                                <p className={`text-lg font-black ${r.cls}`}>{r.value}</p>
                              </div>
                            ))}
                          </div>
                        ) : <p className="text-sm text-neutral-400 font-bold">No AMS attendance data.</p>}
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-3">Invoices</p>
                        <div className="space-y-2">
                          {invs.length ? invs.map((i) => (
                            <div key={i.id} className="bg-white rounded-2xl p-3 border border-neutral-100 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-black text-neutral-800 truncate">{i.description}</p>
                                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">
                                  {i.dueDate ? `due ${new Date(i.dueDate).toLocaleDateString('en-GB')}` : '—'}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-black text-neutral-900">{fmtMoney(i.amount)}</p>
                                <StatusBadge status={i.status === 'overdue' ? 'overdue' : i.status} />
                              </div>
                            </div>
                          )) : <p className="text-sm text-neutral-400 font-bold">No AMS invoices.</p>}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            message={ams.isDemo ? 'No AMS students match your search.' : 'No AMS records available.'}
            hint={ams.isDemo ? 'Demo dataset is active because the AMS is unreachable.' : 'The AMS returns no students for this account.'}
          />
        )}
      </DataTableCard>

      <p className="text-xs text-neutral-400 font-medium text-center flex items-center justify-center gap-1.5">
        <ExternalLink size={12} />
        Records come from the Academy Management System — {ams.isDemo ? 'currently serving demo data' : 'synced read-only'}
      </p>
    </div>
  );
};

export default AmsStudentsPanel;
