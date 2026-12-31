import { type ComponentType, type LazyExoticComponent, Suspense, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { lazyPage } from '@/lib/lazyPage';
import { LanguageProvider, useI18n } from '@/lib/i18n';
import { ThemeProvider } from '@/lib/theme';
import ErrorBoundary from './components/ErrorBoundary';
import PasswordForm from './components/portal/PasswordForm';
import { Btn, ErrorNote, Loading } from './components/portal/ui';
import About from './routes/about';
import Contact from './routes/contact';
import Faq from './routes/faq';
import Home from './routes/index';
import Portal from './routes/portal';
import Programs from './routes/programs';
import { type Screen, isPublic, useAppStore } from './store/useAppStore';
import { useDataStore } from './store/useDataStore';

const loadLayout = () => import('./components/layout/MainLayout');
const loadDashboards = {
  admin: () => import('./pages/admin/AdminDashboard'),
  teacher: () => import('./pages/teacher/TeacherDashboard'),
  student: () => import('./pages/student/StudentDashboard'),
};
/** Downloads what comes right after signing in while the person is still typing. */
const preloadPortal = () => [loadLayout, ...Object.values(loadDashboards)].forEach((load) => load().catch(() => {}));

const MainLayout = lazyPage(loadLayout);
const Attendance = lazyPage(() => import('./pages/teacher/AttendanceSystem'));
const Gradebook = lazyPage(() => import('./pages/teacher/Gradebook'));

const PUBLIC: Partial<Record<Screen, ComponentType>> = { landing: Home, about: About, programs: Programs, contact: Contact, faq: Faq };

/** Which screens exist for which role. The server checks permissions again on every request. */
const PRIVATE: Partial<Record<Screen, LazyExoticComponent<ComponentType>>> = {
  admin_dashboard: lazyPage(loadDashboards.admin),
  admin_students: lazyPage(() => import('./pages/admin/StudentLedgerHub')),
  admin_teachers: lazyPage(() => import('./pages/admin/TeacherLedgerHub')),
  admin_academics: lazyPage(() => import('./pages/admin/AcademicSetup')),
  admin_courses: lazyPage(() => import('./pages/admin/CourseManagement')),
  admin_attendance: Attendance,
  admin_grades: Gradebook,
  admin_teacher_attendance: lazyPage(() => import('./pages/admin/TeacherAttendancePage')),
  admin_finance: lazyPage(() => import('./pages/admin/InstituteFinanceTracker')),
  admin_announcements: lazyPage(() => import('./pages/admin/Announcements')),
  admin_telegram: lazyPage(() => import('./pages/admin/TelegramHub')),
  admin_closed_terms: lazyPage(() => import('./pages/admin/ClosedTerms')),
  admin_semester_closure: lazyPage(() => import('./pages/admin/SemesterClosure')),
  admin_roster: lazyPage(() => import('./pages/admin/AdminRoster')),
  teacher_dashboard: lazyPage(loadDashboards.teacher),
  teacher_roster: lazyPage(() => import('./pages/teacher/StudentRoster')),
  teacher_attendance: Attendance,
  teacher_gradebook: Gradebook,
  teacher_schedule: lazyPage(() => import('./pages/teacher/MySchedule')),
  teacher_salary: lazyPage(() => import('./pages/teacher/MySalaryLedger')),
  student_dashboard: lazyPage(loadDashboards.student),
  student_grades: lazyPage(() => import('./pages/student/StudentGrades')),
  student_attendance: lazyPage(() => import('./pages/student/StudentAttendance')),
  student_timetable: lazyPage(() => import('./pages/student/StudentTimetable')),
  student_fees: lazyPage(() => import('./pages/student/StudentFees')),
  account_settings: lazyPage(() => import('./pages/AccountSettings')),
};

const FullPage = ({ children }: { children: React.ReactNode }) => (
  <div className="dark min-h-screen bg-[#021a12] text-white flex items-center justify-center p-4">{children}</div>
);

/** Shown until someone on a temporary password has chosen their own. */
function FirstPassword() {
  const { user, setUser, logout } = useAppStore();
  return (
    <FullPage>
      <div className="glass-card p-6 sm:p-8 w-full max-w-md space-y-5">
        <h1 className="text-xl font-bold text-[#d4af37]">Welcome, {user!.name}</h1>
        <p className="text-sm text-emerald-50/85">You signed in with a temporary password. Choose your own to continue.</p>
        <PasswordForm username={user!.username} onDone={() => setUser({ ...user!, mustChangePassword: false })} />
        <Btn onClick={() => logout().catch(() => {})} className="w-full">Sign out</Btn>
      </div>
    </FullPage>
  );
}

function PortalApp() {
  const { currentScreen, user, session, restore, setScreen } = useAppStore();
  const { status, error, load } = useDataStore();
  const mustChange = user?.mustChangePassword;

  useEffect(() => void restore(), [restore]);
  useEffect(() => {
    if (user && !mustChange) void load();
  }, [user?.id, mustChange, load]); // eslint-disable-line react-hooks/exhaustive-deps

  const signedOut = session === 'ready' && !user;
  useEffect(() => {
    if (signedOut) preloadPortal();
  }, [signedOut]);

  const allowed = user && (currentScreen === 'account_settings' || currentScreen.startsWith(`${user.role}_`));
  useEffect(() => {
    if (user && !allowed) setScreen(`${user.role}_dashboard`);
  }, [user, allowed, setScreen]);

  if (session !== 'ready') return <FullPage><Loading /></FullPage>;
  if (!user) return <Portal />;
  if (mustChange) return <FirstPassword />;
  const Page = allowed ? PRIVATE[currentScreen] : undefined;
  return (
    <div className="min-h-screen font-sans dark">
      <Suspense fallback={<FullPage><Loading /></FullPage>}>
        <MainLayout>
          {status === 'error' && <div className="mb-5 space-y-3"><ErrorNote>{error}</ErrorNote><Btn onClick={load}>Try again</Btn></div>}
          {status === 'loading' || status === 'idle' ? <Loading /> : <ErrorBoundary key={currentScreen}><Suspense fallback={<Loading />}>{Page && <Page />}</Suspense></ErrorBoundary>}
        </MainLayout>
      </Suspense>
    </div>
  );
}

function Screens() {
  const currentScreen = useAppStore((s) => s.currentScreen);
  const { dir } = useI18n();
  if (!isPublic(currentScreen)) return <div className={dir === 'rtl' ? 'rtl' : ''}><PortalApp /></div>;
  const Page = PUBLIC[currentScreen] ?? Home;
  return <Page />;
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <MotionConfig reducedMotion="user">
          <ErrorBoundary><Screens /></ErrorBoundary>
          <Toaster theme="dark" position="top-center" richColors closeButton />
        </MotionConfig>
      </LanguageProvider>
    </ThemeProvider>
  );
}
