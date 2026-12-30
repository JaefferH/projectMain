import { type ComponentType, type LazyExoticComponent, Suspense, lazy, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { LanguageProvider, useI18n } from '@/lib/i18n';
import { ThemeProvider } from '@/lib/theme';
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

const MainLayout = lazy(() => import('./components/layout/MainLayout'));
const Attendance = lazy(() => import('./pages/teacher/AttendanceSystem'));
const Gradebook = lazy(() => import('./pages/teacher/Gradebook'));

const PUBLIC: Partial<Record<Screen, ComponentType>> = { landing: Home, about: About, programs: Programs, contact: Contact, faq: Faq };

/** Which screens exist for which role. The server checks permissions again on every request. */
const PRIVATE: Partial<Record<Screen, LazyExoticComponent<ComponentType>>> = {
  admin_dashboard: lazy(() => import('./pages/admin/AdminDashboard')),
  admin_students: lazy(() => import('./pages/admin/StudentLedgerHub')),
  admin_teachers: lazy(() => import('./pages/admin/TeacherLedgerHub')),
  admin_academics: lazy(() => import('./pages/admin/AcademicSetup')),
  admin_courses: lazy(() => import('./pages/admin/CourseManagement')),
  admin_attendance: Attendance,
  admin_grades: Gradebook,
  admin_teacher_attendance: lazy(() => import('./pages/admin/TeacherAttendancePage')),
  admin_finance: lazy(() => import('./pages/admin/InstituteFinanceTracker')),
  admin_announcements: lazy(() => import('./pages/admin/Announcements')),
  admin_telegram: lazy(() => import('./pages/admin/TelegramHub')),
  admin_semester_closure: lazy(() => import('./pages/admin/SemesterClosure')),
  admin_roster: lazy(() => import('./pages/admin/AdminRoster')),
  teacher_dashboard: lazy(() => import('./pages/teacher/TeacherDashboard')),
  teacher_roster: lazy(() => import('./pages/teacher/StudentRoster')),
  teacher_attendance: Attendance,
  teacher_gradebook: Gradebook,
  teacher_schedule: lazy(() => import('./pages/teacher/MySchedule')),
  teacher_salary: lazy(() => import('./pages/teacher/MySalaryLedger')),
  student_dashboard: lazy(() => import('./pages/student/StudentDashboard')),
  student_grades: lazy(() => import('./pages/student/StudentGrades')),
  student_attendance: lazy(() => import('./pages/student/StudentAttendance')),
  student_timetable: lazy(() => import('./pages/student/StudentTimetable')),
  student_fees: lazy(() => import('./pages/student/StudentFees')),
  account_settings: lazy(() => import('./pages/AccountSettings')),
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
          {status === 'loading' || status === 'idle' ? <Loading /> : <Suspense fallback={<Loading />}>{Page && <Page key={currentScreen} />}</Suspense>}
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
          <Screens />
          <Toaster theme="dark" position="top-center" richColors closeButton />
        </MotionConfig>
      </LanguageProvider>
    </ThemeProvider>
  );
}
