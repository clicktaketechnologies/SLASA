import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Link } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MessageCircle } from 'lucide-react';
import { useSiteSettings } from './hooks/useSiteSettings';
import { VersionSyncProvider } from './versioning/clientSync';
import { PreviewProvider, PreviewBanner, usePreview } from './versioning/preview';
import { autoMigrateIfSuperAdmin } from './versioning/migrations';

// Route-level code splitting: the landing bundle no longer ships the
// admin panel, markdown renderer or recharts (v1 shipped everything —
// a 1.17 MB chunk).
const Login = lazy(() => import('./pages/Login'));
const Courses = lazy(() => import('./pages/Courses'));
const Registration = lazy(() => import('./pages/Registration'));
const BookAssessment = lazy(() => import('./pages/BookAssessment'));
const DynamicPage = lazy(() => import('./pages/DynamicPage'));
const NotFound = lazy(() => import('./pages/NotFound'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const Tuition = lazy(() => import('./pages/Tuition'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Retakes = lazy(() => import('./pages/Retakes'));
const Careers = lazy(() => import('./pages/Careers'));
const FAQ = lazy(() => import('./pages/FAQ'));
const Venue = lazy(() => import('./pages/Venue'));
const Gallery = lazy(() => import('./pages/Gallery'));
const StaffGallery = lazy(() => import('./pages/StaffGallery'));
const News = lazy(() => import('./pages/News'));
const ParentFeedback = lazy(() => import('./pages/ParentFeedback'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/TermsOfService'));
const CookiePolicy = lazy(() => import('./pages/CookiePolicy'));
const Certifications = lazy(() => import('./pages/Certifications'));

const AdminLayout = lazy(() => import('./admin/AdminLayout'));
const AdminDashboard = lazy(() => import('./admin/Dashboard'));
const AdminLeads = lazy(() => import('./admin/Leads'));
const AdminAssessments = lazy(() => import('./admin/Assessments'));
const AdminStudents = lazy(() => import('./admin/Students'));
const AdminTutors = lazy(() => import('./admin/Tutors'));
const AdminSchedule = lazy(() => import('./admin/Schedule'));
const AdminPayments = lazy(() => import('./admin/Payments'));
const AdminCourses = lazy(() => import('./admin/Courses'));
const AdminCMS = lazy(() => import('./admin/CMS'));
const AdminFeedback = lazy(() => import('./admin/Feedback'));
const AdminUsers = lazy(() => import('./admin/Users'));
const AdminSettings = lazy(() => import('./admin/Settings'));
const AdminVersions = lazy(() => import('./admin/Versions'));
const AdminAIAssistant = lazy(() => import('./admin/AIAssistant'));
const AssistantWidget = lazy(() => import('./components/AssistantWidget'));
const TeacherPortal = lazy(() => import('./admin/TeacherPortal'));
const StudentPortal = lazy(() => import('./admin/StudentPortal'));
const ParentPortal = lazy(() => import('./admin/ParentPortal'));
const HomeworkManager = lazy(() => import('./admin/HomeworkManager'));
const QuizManager = lazy(() => import('./admin/QuizManager'));
const StudyMaterials = lazy(() => import('./admin/StudyMaterials'));
const StudentHomework = lazy(() => import('./admin/StudentHomework'));
const StudentQuizzes = lazy(() => import('./admin/StudentQuizzes'));
const StudentTimetable = lazy(() => import('./admin/StudentTimetable'));

import { GuardedPage } from './admin/guards';
import { Role } from './types';

const STAFF_ROLES: Role[] = ['super_admin', 'admin', 'staff'];
const ADMIN_ROLES: Role[] = ['super_admin', 'admin'];
const TEACHER_ROLES: Role[] = ['super_admin', 'admin', 'staff', 'teacher'];
const STUDENT_ROLES: Role[] = ['student', 'super_admin', 'admin'];
const PARENT_ROLES: Role[] = ['parent', 'super_admin', 'admin'];
/** Staff + teachers — everyone who manages academic content. */
const ACADEMIC_ROLES: Role[] = ['super_admin', 'admin', 'staff', 'teacher'];
/** Library is read for students, managed by staff/teachers. */
const LIBRARY_ROLES: Role[] = ['student', 'super_admin', 'admin', 'staff', 'teacher'];

const PageFallback = () => (
  <div className="pt-40 pb-40 flex items-center justify-center">
    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" />
  </div>
);

// Scroll to top on route change
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

// Per-route SEO: title + description for every public page
const SEO_ROUTES: Record<string, { title: string; description: string; path?: string }> = {
  '/': {
    title: 'Slasa Academy | English, Maths & Science Tuition in Nottingham — KS1 to A Level',
    description: 'Ofsted-registered English, Maths and Science tuition centre in Nottingham (est. 2007). KS1 to A Level group lessons from £30/week. Book a free assessment today.',
    path: '/',
  },
  '/courses': { title: 'Courses — KS1 to A Level, 11+, SATs & Urdu | Slasa Academy', description: 'Explore our full range of tuition programmes for KS1, KS2, KS3, GCSE, A Level, 11+, SATs and Urdu in Nottingham.', path: '/courses' },
  '/book-assessment': { title: 'Book a Free Assessment | Slasa Academy Nottingham', description: 'Free, no-obligation assessment with a qualified teacher — in centre or online.', path: '/book-assessment' },
  '/pricing': { title: 'Tuition Fees & Plans | Slasa Academy Nottingham', description: 'Group lessons from £30/week, 11+ from £40/week, one-to-one from £40/week and A Level from £50/week. Free initial assessment and feedback.', path: '/pricing' },
  '/registration': { title: 'Enrol Your Child | Slasa Academy Nottingham', description: 'Register your interest online — our team contacts you within 24–48 hours.', path: '/registration' },
  '/about': { title: 'About Slasa Academy | Trusted Nottingham Tuition Centre', description: 'Meet Slasa Academy — our mission, leadership and results in Nottingham.' },
  '/contact': { title: 'Contact Slasa Academy | Nottingham Tuition Centre', description: 'Call 0115 916 8231 or 0796 804 6444, email info@slasa.co.uk or send us a message.', path: '/contact' },
  '/tuition': { title: 'Our Tuition Methodology | Slasa Academy', description: 'How we teach: personalised plans, weekly sessions and measurable progress tracking.' },
  '/retakes': { title: 'GCSE Retake Support | Slasa Academy Nottingham', description: 'Structured GCSE retake programmes across AQA, Edexcel and OCR.' },
  '/careers': { title: 'Teaching Careers at Slasa Academy | Nottingham', description: 'Join our team of qualified, DBS-checked tutors.' },
  '/faq': { title: 'FAQs | Slasa Academy Nottingham Tuition', description: 'Answers to common questions about fees, sessions, safeguarding and enrolment.' },
  '/venue': { title: 'Our Nottingham Centre | Slasa Academy', description: 'Visit our Basford, Nottingham tuition centre.' },
  '/gallery': { title: 'Student Gallery | Slasa Academy', description: 'Moments from our Nottingham tuition centre.' },
  '/staff': { title: 'Meet Our Tutors | Slasa Academy Nottingham', description: 'Qualified, DBS-checked teachers and tutors.' },
  '/news': { title: 'News & Updates | Slasa Academy', description: 'Latest news, term dates and academy updates.' },
  '/feedback': { title: 'Parent Feedback | Slasa Academy', description: 'What Nottingham parents say about our tuition.' },
  '/login': { title: 'Sign In | Slasa Academy Portal', description: 'Sign in to the Slasa Academy student, parent, teacher and admin portal.' },
};

const SEOManager = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const route = SEO_ROUTES[pathname];
    if (!route) return;
    document.title = route.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (meta) meta.setAttribute('content', route.description);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical && route.path) canonical.href = `https://slasa-uk.web.app${route.path}`;
  }, [pathname]);
  return null;
};

const WhatsAppButton = () => {
  const settings = useSiteSettings();
  return (
    <a
      href={`https://wa.me/${settings.whatsapp}`}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-20 md:bottom-8 right-8 bg-[#25D366] text-white p-4 rounded-full shadow-2xl hover:scale-110 transition-transform z-50 flex items-center justify-center group"
      title="Chat with us on WhatsApp"
      aria-label="Chat with us on WhatsApp"
    >
      <MessageCircle size={32} />
      <span className="max-w-0 overflow-hidden group-hover:max-w-xs group-hover:ml-2 transition-all duration-300 font-bold whitespace-nowrap">
        WhatsApp Us
      </span>
    </a>
  );
};

const AppContent = () => {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const preview = usePreview();

  return (
    <div className={`min-h-screen flex flex-col ${preview.active ? 'pt-12' : ''}`}>
      <PreviewBanner />
      {!isAdminRoute && <Navbar />}
      <main className="flex-grow">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/courses/:slug" element={<Courses />} />
            <Route path="/book-assessment" element={<BookAssessment />} />
            <Route path="/registration" element={<Registration />} />
            <Route path="/p/:slug" element={<DynamicPage />} />
            <Route path="/about" element={<About />} />
            <Route path="/certifications" element={<Certifications />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/tuition" element={<Tuition />} />
            <Route path="/pricing" element={<Pricing />} />
            <Route path="/retakes" element={<Retakes />} />
            <Route path="/careers" element={<Careers />} />
            <Route path="/faq" element={<FAQ />} />
            <Route path="/venue" element={<Venue />} />
            <Route path="/gallery" element={<Gallery />} />
            <Route path="/staff" element={<StaffGallery />} />
            <Route path="/news" element={<News />} />
            <Route path="/feedback" element={<ParentFeedback />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/cookies" element={<CookiePolicy />} />

            {/* Admin — shell guards sign-in + valid role */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="leads" element={<GuardedPage roles={STAFF_ROLES} component={AdminLeads} />} />
              <Route path="assessments" element={<GuardedPage roles={STAFF_ROLES} component={AdminAssessments} />} />
              <Route path="students" element={<GuardedPage roles={STAFF_ROLES} component={AdminStudents} />} />
              <Route path="tutors" element={<GuardedPage roles={STAFF_ROLES} component={AdminTutors} />} />
              <Route path="schedule" element={<GuardedPage roles={STAFF_ROLES} component={AdminSchedule} />} />
              <Route path="payments" element={<GuardedPage roles={STAFF_ROLES} component={AdminPayments} />} />
              <Route path="courses" element={<GuardedPage roles={ADMIN_ROLES} component={AdminCourses} />} />
              <Route path="cms" element={<GuardedPage roles={ADMIN_ROLES} component={AdminCMS} />} />
              <Route path="feedback" element={<GuardedPage roles={STAFF_ROLES} component={AdminFeedback} />} />
              <Route path="assistant" element={<GuardedPage roles={ADMIN_ROLES} component={AdminAIAssistant} />} />
              <Route path="users" element={<GuardedPage roles={ADMIN_ROLES} component={AdminUsers} />} />
              <Route path="settings" element={<GuardedPage roles={ADMIN_ROLES} component={AdminSettings} />} />
              <Route path="versions" element={<GuardedPage roles={ADMIN_ROLES} component={AdminVersions} />} />

              {/* Portals */}
              <Route path="teacher/lessons" element={<GuardedPage roles={TEACHER_ROLES} component={TeacherPortal} />} />
              <Route path="teacher/sessions" element={<AdminSchedule scope="teacher" />} />
              <Route path="teacher/students" element={<GuardedPage roles={TEACHER_ROLES} component={AdminStudents} />} />
              <Route path="student/lessons" element={<GuardedPage roles={STUDENT_ROLES} component={StudentPortal} />} />
              <Route path="student/progress" element={<GuardedPage roles={STUDENT_ROLES} component={StudentPortal} />} />
              <Route path="parent/progress" element={<GuardedPage roles={PARENT_ROLES} component={ParentPortal} />} />
              <Route path="parent/feedback" element={<ParentPortal />} />
              <Route path="parent/updates" element={<ParentPortal />} />

              {/* Academic Management (v3.5) — staff/tutor tools */}
              <Route path="homework" element={<GuardedPage roles={ACADEMIC_ROLES} component={HomeworkManager} />} />
              <Route path="quizzes" element={<GuardedPage roles={ACADEMIC_ROLES} component={QuizManager} />} />
              <Route path="materials" element={<GuardedPage roles={LIBRARY_ROLES} component={StudyMaterials} />} />

              {/* Academic Management (v3.5) — student views */}
              <Route path="student/homework" element={<GuardedPage roles={STUDENT_ROLES} component={StudentHomework} />} />
              <Route path="student/quizzes" element={<GuardedPage roles={STUDENT_ROLES} component={StudentQuizzes} />} />
              <Route path="student/timetable" element={<GuardedPage roles={STUDENT_ROLES} component={StudentTimetable} />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!isAdminRoute && <Footer />}

      {!isAdminRoute && <WhatsAppButton />}

      {/* SLASA Assistant — AI admissions & student support chatbot (v3.7) */}
      {!isAdminRoute && (
        <Suspense fallback={null}>
          <AssistantWidget />
        </Suspense>
      )}

      {/* Sticky Enroll Button for Mobile */}
      {!isAdminRoute && (
        <div className="md:hidden fixed bottom-0 left-0 w-full p-4 bg-white/90 backdrop-blur-md border-t border-slate-200 z-40 flex gap-3">
          <Link to="/book-assessment" className="btn-primary flex-1 py-3 text-center text-sm">
            Free Assessment
          </Link>
          <Link to="/registration" className="btn-outline flex-1 py-3 text-center text-sm border-primary text-primary">
            Enrol Now
          </Link>
        </div>
      )}
    </div>
  );
};

/** Boot-time schema migration for super admins (spec: runs automatically on app init). */
const AutoMigrationRunner = () => {
  const { role, loading } = useAuth();
  useEffect(() => {
    if (!loading && role) autoMigrateIfSuperAdmin(role);
  }, [loading, role]);
  return null;
};

export default function App() {
  return (
    <AuthProvider>
      <VersionSyncProvider>
        <PreviewProvider>
          <Router>
            <ScrollToTop />
            <SEOManager />
            <AutoMigrationRunner />
            <AppContent />
          </Router>
        </PreviewProvider>
      </VersionSyncProvider>
    </AuthProvider>
  );
}
