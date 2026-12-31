import React from 'react';
import { Link, useNavigate, useLocation, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  BookOpen,
  MessageSquare,
  TrendingUp,
  ShieldCheck,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  Wallet,
  FileText,
  UserCog,
  GitBranch,
  NotebookPen,
  ListChecks,
  CalendarDays,
  LibraryBig,
  Globe,
  Eye,
  Bot,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Loading } from './ui';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { usePreview } from '../versioning/preview';

interface MenuItem {
  title: string;
  icon: React.ElementType;
  path: string;
}

interface MenuSection {
  /** Optional group label rendered above the items (e.g. "Academic Management"). */
  label?: string;
  items: MenuItem[];
}

const AdminLayout: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const { user, role, loading, isAdmin, isStaff, logout } = useAuth();
  const settings = useSiteSettings();
  const preview = usePreview();
  const navigate = useNavigate();
  const location = useLocation();

  React.useEffect(() => {
    if (!loading && !user) navigate('/login', { replace: true });
    if (!loading && user && !role) navigate('/', { replace: true });
  }, [loading, user, role, navigate]);

  // Lock body scroll while the mobile drawer is open.
  React.useEffect(() => {
    document.body.style.overflow = isSidebarOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isSidebarOpen]);

  const getMenuSections = (): MenuSection[] => {
    const base: MenuSection = { items: [{ title: 'Dashboard', icon: LayoutDashboard, path: '/admin' }] };

    // Academic Management — homework, MCQ question banks, study library.
    const academic: MenuSection = {
      label: 'Academic Management',
      items: [
        { title: 'Homework', icon: NotebookPen, path: '/admin/homework' },
        { title: 'MCQs & Quizzes', icon: ListChecks, path: '/admin/quizzes' },
        { title: 'Study Materials', icon: LibraryBig, path: '/admin/materials' },
      ],
    };

    if (isStaff) {
      const operations: MenuSection = {
        items: [
          { title: 'Leads', icon: TrendingUp, path: '/admin/leads' },
          { title: 'Assessments', icon: ClipboardList, path: '/admin/assessments' },
          { title: 'Students', icon: Users, path: '/admin/students' },
          { title: 'Tutors & Staff', icon: GraduationCap, path: '/admin/tutors' },
          { title: 'Schedule', icon: CalendarCheck, path: '/admin/schedule' },
          { title: 'Payments', icon: Wallet, path: '/admin/payments' },
          { title: 'Feedback', icon: MessageSquare, path: '/admin/feedback' },
        ],
      };
      const system: MenuSection = {
        label: 'System',
        items: [
          { title: 'Courses CMS', icon: BookOpen, path: '/admin/courses' },
          { title: 'Content CMS', icon: FileText, path: '/admin/cms' },
          { title: 'AI Assistant', icon: Bot, path: '/admin/assistant' },
          { title: 'Users & Roles', icon: UserCog, path: '/admin/users' },
          { title: 'Versions & Releases', icon: GitBranch, path: '/admin/versions' },
          { title: 'Settings', icon: Settings, path: '/admin/settings' },
        ],
      };
      return isAdmin ? [base, operations, academic, system] : [base, operations, academic];
    }

    if (role === 'teacher') {
      const teaching: MenuSection = {
        items: [
          { title: 'My Lessons', icon: BookOpen, path: '/admin/teacher/lessons' },
          { title: 'My Sessions', icon: CalendarCheck, path: '/admin/teacher/sessions' },
          { title: 'My Students', icon: Users, path: '/admin/teacher/students' },
        ],
      };
      return [base, teaching, academic];
    }

    if (role === 'student') {
      const learning: MenuSection = {
        label: 'My Learning',
        items: [
          { title: 'Homework', icon: NotebookPen, path: '/admin/student/homework' },
          { title: 'MCQs & Quizzes', icon: ListChecks, path: '/admin/student/quizzes' },
          { title: 'Timetable', icon: CalendarDays, path: '/admin/student/timetable' },
          { title: 'Study Materials', icon: LibraryBig, path: '/admin/materials' },
        ],
      };
      const portal: MenuSection = {
        items: [
          { title: 'My Lessons', icon: BookOpen, path: '/admin/student/lessons' },
          { title: 'My Progress', icon: TrendingUp, path: '/admin/student/progress' },
        ],
      };
      return [base, learning, portal];
    }

    if (role === 'parent') {
      return [
        base,
        {
          items: [
            { title: 'Child Progress', icon: TrendingUp, path: '/admin/parent/progress' },
            { title: 'Teacher Feedback', icon: MessageSquare, path: '/admin/parent/feedback' },
          ],
        },
      ];
    }

    return [base];
  };

  const menuSections = getMenuSections();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50">
        <Loading />
      </div>
    );
  }

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex items-stretch">
      {/* Sidebar — full-height, sticky on desktop, off-canvas drawer on mobile */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 w-64 shrink-0 h-screen bg-[#111827] text-white flex flex-col justify-between overflow-y-auto transition-transform duration-300 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <Link to="/admin" className="flex items-center space-x-2 min-w-0">
            <ShieldCheck className="text-secondary shrink-0" size={22} />
            <span className="font-black text-lg tracking-tight truncate">Admin Panel</span>
          </Link>
          <button onClick={() => setIsSidebarOpen(false)} className="lg:hidden p-1" aria-label="Close menu">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {menuSections.map((section, si) => (
            <div key={si} className="space-y-1">
              {section.label && (
                <p className="px-3 pt-4 pb-1.5 text-[9px] font-black uppercase tracking-[0.18em] text-white/30 select-none">
                  {section.label}
                </p>
              )}
              {si > 0 && !section.label && <div className="pt-2" />}
              {section.items.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsSidebarOpen(false)}
                  className={`flex items-center space-x-3 px-3 py-2.5 rounded-xl transition-all ${
                    location.pathname === item.path
                      ? 'bg-primary text-white shadow-lg shadow-primary/20'
                      : 'text-white/60 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <item.icon size={18} className="shrink-0" />
                  <span className="font-bold text-[13px] leading-none">{item.title}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="shrink-0 p-3 border-t border-white/10 bg-[#111827]">
          <Link
            to="/"
            className="flex items-center space-x-3 px-3 py-2.5 w-full rounded-xl text-white/60 hover:bg-white/5 hover:text-white transition-all mb-1"
          >
            <Globe size={18} className="shrink-0" />
            <span className="font-bold text-[13px] leading-none">View Website</span>
          </Link>
          <button
            onClick={handleLogout}
            className="flex items-center space-x-3 px-3 py-2.5 w-full rounded-xl text-white/60 hover:bg-red-500/10 hover:text-red-500 transition-all"
          >
            <LogOut size={18} className="shrink-0" />
            <span className="font-bold text-[13px] leading-none">Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="bg-white border-b border-neutral-200 h-16 flex items-center justify-between px-4 md:px-6 sticky top-0 z-40">
          <div className="flex items-center space-x-4">
            <button onClick={() => setIsSidebarOpen(true)} className="lg:hidden text-neutral-500" aria-label="Open menu">
              <Menu size={24} />
            </button>
            <p className="font-black text-neutral-800 text-sm hidden sm:block">{settings.academyName}</p>
          </div>

          <div className="flex items-center space-x-4">
            {preview.active && (
              <span className="hidden md:flex items-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest">
                <Eye size={11} />
                Read-Only Preview · {preview.state?.release.version}
              </span>
            )}
            <div className="flex items-center space-x-3 pl-4 border-l border-neutral-200">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-black text-neutral-900 max-w-[160px] truncate">
                  {user.displayName || user.email}
                </p>
                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">
                  {role?.replace('_', ' ')}
                </p>
              </div>
              <img
                src={user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.email || 'A')}&background=00247D&color=fff&bold=true`}
                className="w-10 h-10 rounded-full border-2 border-neutral-100"
                alt="Profile"
              />
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 md:p-8 lg:p-10">
          <Outlet />
        </div>
      </main>

      {/* Mobile overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-neutral-900/50 z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden
        />
      )}
    </div>
  );
};

export default AdminLayout;
