import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Users,
  BookOpen,
  ClipboardList,
  Wallet,
  AlertCircle,
  ArrowRight,
  CheckCircle,
  CalendarCheck,
  RefreshCw,
} from 'lucide-react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
} from 'firebase/firestore';
import { db } from '../firebase';
import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLiveQuery, StatCard, StatusBadge, EmptyState, Loading, ErrorPanel, PageHeader } from './ui';
import { fmtDate, fmtMoney } from '../lib/format';
import { Lead, AuditEntry, PaymentRecord } from '../types';
import TeacherPortal from './TeacherPortal';
import StudentPortal from './StudentPortal';
import ParentPortal from './ParentPortal';

const Dashboard: React.FC = () => {
  const { role, isStaff } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalStudents: 0,
    activeLeads: 0,
    pendingAssessments: 0,
    monthRevenue: 0,
    outstanding: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const recentLeads = useLiveQuery<Lead>(
    () => query(collection(db, 'leads'), orderBy('createdAt', 'desc'), limit(5)),
    []
  );
  const recentActivity = useLiveQuery<AuditEntry>(
    () => query(collection(db, 'audit_log'), orderBy('at', 'desc'), limit(6)),
    []
  );

  const fetchStats = async () => {
    if (!isStaff) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const [studentsSnap, activeLeadsSnap, assessmentsSnap, paymentsSnap] = await Promise.all([
        getDocs(query(collection(db, 'students'), where('status', '==', 'active'))),
        getDocs(query(collection(db, 'leads'), where('status', 'in', ['new', 'contacted', 'booked']))),
        getDocs(query(collection(db, 'assessments'), where('status', 'in', ['requested', 'scheduled']))),
        getDocs(collection(db, 'payments')),
      ]);

      const payments = paymentsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) as PaymentRecord[];
      const monthRevenue = payments
        .filter((p) => p.status === 'paid' && (p.paidAt?.seconds ?? 0) * 1000 >= monthStart)
        .reduce((sum, p) => sum + (p.amount || 0), 0);
      const outstanding = payments
        .filter((p) => p.status !== 'paid')
        .reduce((sum, p) => sum + (p.amount || 0), 0);

      setStats({
        totalStudents: studentsSnap.size,
        activeLeads: activeLeadsSnap.size,
        pendingAssessments: assessmentsSnap.size,
        monthRevenue,
        outstanding,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStaff]);

  // Role-specific portals
  if (role === 'teacher') return <TeacherPortal />;
  if (role === 'student') return <StudentPortal />;
  if (role === 'parent') return <ParentPortal />;

  const leads = recentLeads.items;

  return (
    <div className="space-y-10">
      <PageHeader
        title="Academy Overview"
        subtitle="Live figures straight from Firestore — no sample data."
      >
        <button
          onClick={fetchStats}
          disabled={loading}
          className="bg-white border border-neutral-200 px-4 py-2.5 rounded-xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center space-x-2"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
        <button
          onClick={() => navigate('/admin/leads')}
          className="btn-primary px-6 py-2.5 text-sm font-bold shadow-lg shadow-secondary/20"
        >
          Review Leads
        </button>
      </PageHeader>

      {error && <ErrorPanel message={`Could not load dashboard stats: ${error}`} />}

      {loading ? (
        <Loading />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
          <StatCard title="Active Students" value={stats.totalStudents} icon={Users} tone="blue" hint="students collection" />
          <StatCard title="Active Leads" value={stats.activeLeads} icon={TrendingUp} tone="green" hint="new + contacted + booked" />
          <StatCard title="Assessments Pending" value={stats.pendingAssessments} icon={ClipboardList} tone="purple" hint="requested + scheduled" />
          <StatCard title="Revenue This Month" value={fmtMoney(stats.monthRevenue)} icon={Wallet} tone="orange" hint="payments marked paid" />
          <StatCard title="Outstanding Fees" value={fmtMoney(stats.outstanding)} icon={AlertCircle} tone="red" hint="pending + overdue" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Recent Leads */}
        <div className="lg:col-span-2 bg-white rounded-[3rem] border border-neutral-100 shadow-sm overflow-hidden">
          <div className="p-8 border-b border-neutral-100 flex items-center justify-between">
            <h3 className="text-xl font-black text-neutral-900 tracking-tight">Recent Leads</h3>
            <Link to="/admin/leads" className="text-primary font-bold text-sm hover:underline">View All</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-neutral-50">
                  {['Name', 'Status', 'Date', ''].map((h, i) => (
                    <th key={h + i} className="px-6 md:px-8 py-4 text-xs font-black text-neutral-400 uppercase tracking-widest">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {recentLeads.loading ? (
                  <tr><td colSpan={4}><Loading /></td></tr>
                ) : leads.length > 0 ? leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-neutral-50 transition-all">
                    <td className="px-6 md:px-8 py-5">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center font-black text-primary text-xs">
                          {(lead.name || '?').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-neutral-900">{lead.name}</p>
                          <p className="text-xs text-neutral-400 font-medium">{lead.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 md:px-8 py-5"><StatusBadge status={lead.status} /></td>
                    <td className="px-6 md:px-8 py-5 text-sm text-neutral-400 font-medium">{fmtDate(lead.createdAt)}</td>
                    <td className="px-6 md:px-8 py-5">
                      <Link to="/admin/leads" className="text-neutral-400 hover:text-primary transition-colors inline-flex" aria-label={`Open ${lead.name}`}>
                        <ArrowRight size={18} />
                      </Link>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState message="No leads yet." hint="New website registrations and contact-form enquiries will appear here in real time." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Actions + Recent Activity */}
        <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm p-8">
          <h3 className="text-xl font-black text-neutral-900 tracking-tight mb-8">Quick Actions</h3>
          <div className="space-y-4">
            {[
              { label: 'Add New Student', hint: 'Manual enrollment', path: '/admin/students?new=1', icon: Users, cls: 'bg-primary/5 border-primary/10 hover:bg-primary/10', iconBg: 'bg-primary', text: 'text-primary' },
              { label: 'Book Assessment', hint: 'Schedule a free assessment', path: '/admin/assessments', icon: CalendarCheck, cls: 'bg-secondary/5 border-secondary/10 hover:bg-secondary/10', iconBg: 'bg-secondary', text: 'text-secondary' },
              { label: 'Create Session', hint: 'Timetable a class', path: '/admin/schedule?new=1', icon: BookOpen, cls: 'bg-brand-orange/5 border-brand-orange/10 hover:bg-brand-orange/10', iconBg: 'bg-brand-orange', text: 'text-brand-orange' },
            ].map((action) => (
              <Link
                key={action.label}
                to={action.path}
                className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all group ${action.cls}`}
              >
                <div className="flex items-center space-x-4">
                  <div className={`${action.iconBg} text-white p-3 rounded-xl`}>
                    <action.icon size={20} />
                  </div>
                  <div className="text-left">
                    <p className={`font-bold ${action.text}`}>{action.label}</p>
                    <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">{action.hint}</p>
                  </div>
                </div>
                <ArrowRight className="text-neutral-300 group-hover:translate-x-1 transition-transform" size={20} />
              </Link>
            ))}
          </div>

          <div className="mt-10">
            <h4 className="text-xs font-black text-neutral-400 uppercase tracking-widest mb-6">Recent Activity</h4>
            <div className="space-y-5">
              {recentActivity.loading ? (
                <Loading />
              ) : recentActivity.items.length > 0 ? recentActivity.items.map((entry, i) => (
                <motion.div
                  key={entry.id ?? i}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="flex items-start space-x-4"
                >
                  <div className="text-green-500 mt-0.5 shrink-0">
                    <CheckCircle size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-neutral-900 truncate">
                      <span className="font-black">{entry.actorName || entry.actorEmail}</span> {entry.summary || `${entry.action} on ${entry.entity}`}
                    </p>
                    <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">{fmtDate(entry.at)}</p>
                  </div>
                </motion.div>
              )) : (
                <p className="text-sm text-neutral-400 font-medium">No admin activity recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
