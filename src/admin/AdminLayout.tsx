import React from 'react';
import { Link, useNavigate, useLocation, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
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
  Eye,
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

  const getMenuItems = (): MenuItem[] => {
    const base: MenuItem[] = [{ title: 'Dashboard', icon: LayoutDashboard, path: '/admin' }];

    if (isStaff) {
      const staffItems: MenuItem[] = [
        { title: 'Leads', icon: TrendingUp, path: '/admin/leads' },
        { title: 'Assessments', icon: ClipboardList, path: '/admin/assessments' },
        { title: 'Students', icon: Users, path: '/admin/students' },
        { title: 'Tutors & Staff', icon: GraduationCap, path: '/admin/tutors' },
        { title: 'Schedule', icon: CalendarCheck, path: '/admin/schedule' },
        { title: 'Payments', icon: Wallet, path: '/admin/payments' },
        { title: 'Feedback', icon: MessageSquare, path: '/admin/feedback' },
      ];
      if (isAdmin) {
        staffItems.push(
          { title: 'Courses CMS', icon: BookOpen, path: '/admin/courses' },
          { title: 'Content CMS', icon: FileText, path: '/admin/cms' },
          { title: 'Users & Roles', icon: UserCog, path: '/admin/users' },
          { title: 'Versions & Releases', icon: GitBranch, path: '/admin/versions' },
          { title: 'Settings', icon: Settings, path: '/admin/settings' }
        );
      }
      return [...base, ...staffItems];
    }

    if (role === 'teacher') {
      return [
        ...base,
        { title: 'My Lessons', icon: BookOpen, path: '/admin/teacher/lessons' },
        { title: 'My Sessions', icon: CalendarCheck, path: '/admin/teacher/sessions' },
        { title: 'My Students', icon: Users, path: '/admin/teacher/students' },
      ];
    }

    if (role === 'student') {
      return [
        ...base,
        { title: 'My Lessons', icon: BookOpen, path: '/admin/student/lessons' },
        { title: 'My Progress', icon: TrendingUp, path: '/admin/student/progress' },
      ];
    }

    if (role === 'parent') {
      return [
        ...base,
        { title: 'Child Progress', icon: TrendingUp, path: '/admin/parent/progress' },
        { title: 'Teacher Feedback', icon: MessageSquare, path: '/admin/parent/feedback' },
      ];
    }

    return base;
  };

  const menuItems = getMenuItems();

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
    <div className="min-h-screen bg-neutral-50 flex">
      {/* Sidebar */}
      <aside
        className={`bg-neutral-900 text-white w-64 fixed h-full transition-transform duration-300 z-50 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 lg:static`}
      >
        <div className="p-6 flex items-center justify-between border-b border-white/10">
          <Link to="/admin" className="flex items-center space-x-2">
            <ShieldCheck className="text-secondary" size={24} />
            <span className="font-black text-xl tracking-tight">Admin Panel</span>
          </Link>
          <button onClick={() => setIsSidebarOpen(false)} className="lg:hidden" aria-label="Close menu">
            <X size={20} />
          </button>
        </div>

        <nav className="p-4 space-y-1.5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 220px)' }}>
          {menuItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setIsSidebarOpen(false)}
              className={`flex items-center space-x-3 p-3 rounded-xl transition-all ${
                location.pathname === item.path
                  ? 'bg-primary text-white shadow-lg shadow-primary/20'
                  : 'text-white/60 hover:bg-white/5 hover:text-white'
              }`}
            >
              <item.icon size={20} />
              <span className="font-bold text-sm">{item.title}</span>
            </Link>
          ))}
        </nav>

        <div className="absolute bottom-0 w-full p-4 border-t border-white/10 bg-neutral-900">
          <Link
            to="/"
            className="flex items-center space-x-3 p-3 w-full rounded-xl text-white/60 hover:bg-white/5 hover:text-white transition-all mb-1"
          >
            <Search size={20} />
            <span className="font-bold text-sm">View Website</span>
          </Link>
          <button
            onClick={handleLogout}
            className="flex items-center space-x-3 p-3 w-full rounded-xl text-white/60 hover:bg-red-500/10 hover:text-red-500 transition-all"
          >
            <LogOut size={20} />
            <span className="font-bold text-sm">Logout</span>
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
