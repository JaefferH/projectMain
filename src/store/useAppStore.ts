import { create } from 'zustand';
import { ApiError, api, setSessionEndHandler } from '@/lib/api';
import type { Me } from '@/lib/types';
import { useDataStore } from './useDataStore';

/** Every page and its address, so refresh, the back button and links all work. */
export const PATHS = {
  landing: '/',
  about: '/about',
  programs: '/programs',
  contact: '/contact',
  faq: '/faq',
  auth: '/portal',
  admin_dashboard: '/portal/admin',
  admin_students: '/portal/admin/students',
  admin_teachers: '/portal/admin/teachers',
  admin_academics: '/portal/admin/academic-setup',
  admin_courses: '/portal/admin/courses',
  admin_attendance: '/portal/admin/attendance',
  admin_grades: '/portal/admin/results',
  admin_teacher_attendance: '/portal/admin/teacher-attendance',
  admin_finance: '/portal/admin/finance',
  admin_announcements: '/portal/admin/announcements',
  admin_telegram: '/portal/admin/telegram',
  admin_closed_terms: '/portal/admin/closed-terms',
  admin_semester_closure: '/portal/admin/term-closure',
  admin_roster: '/portal/admin/administrators',
  teacher_dashboard: '/portal/teacher',
  teacher_roster: '/portal/teacher/students',
  teacher_attendance: '/portal/teacher/attendance',
  teacher_gradebook: '/portal/teacher/gradebook',
  teacher_schedule: '/portal/teacher/schedule',
  teacher_salary: '/portal/teacher/salary',
  student_dashboard: '/portal/student',
  student_grades: '/portal/student/grades',
  student_attendance: '/portal/student/attendance',
  student_timetable: '/portal/student/timetable',
  student_fees: '/portal/student/fees',
  account_settings: '/portal/account',
} as const;

export type Screen = keyof typeof PATHS;

export const isPublic = (screen: Screen) => !PATHS[screen].startsWith('/portal');

const screenFromUrl = (): Screen => {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const found = (Object.keys(PATHS) as Screen[]).find((s) => PATHS[s] === path);
  return found ?? (/^\/(portal|auth|login)/.test(path) ? 'auth' : 'landing');
};

interface AppState {
  currentScreen: Screen;
  user: Me | null;
  /** 'unknown' until the server has been asked who is signed in. */
  session: 'unknown' | 'checking' | 'ready';
  notice: string;
  setScreen: (screen: Screen) => void;
  restore: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: Me) => void;
}

export const useAppStore = create<AppState>()((set, get) => ({
  currentScreen: screenFromUrl(),
  user: null,
  session: 'unknown',
  notice: '',

  setScreen: (screen) => {
    if (window.location.pathname !== PATHS[screen]) window.history.pushState(null, '', PATHS[screen]);
    set({ currentScreen: screen });
    window.scrollTo(0, 0);
  },

  restore: async () => {
    if (get().session !== 'unknown') return;
    set({ session: 'checking' });
    try {
      set({ user: await api.get<Me>('/auth/me'), notice: '' });
    } catch (error) {
      const signedOut = error instanceof ApiError && error.status === 401;
      set({ user: null, notice: signedOut || !(error instanceof Error) ? '' : error.message });
    }
    set({ session: 'ready' });
  },

  login: async (username, password) => {
    const user = await api.post<Me>('/auth/login', { username, password });
    useDataStore.getState().clear();
    set({ user, session: 'ready', notice: '' });
    get().setScreen(`${user.role}_dashboard`);
  },

  logout: async () => {
    await api.post('/auth/logout');
    useDataStore.getState().clear();
    set({ user: null, notice: '' });
    get().setScreen('landing');
  },

  setUser: (user) => set({ user }),
}));

setSessionEndHandler(() => {
  if (!useAppStore.getState().user) return;
  useDataStore.getState().clear();
  useAppStore.setState({ user: null, session: 'ready', notice: 'Your session has ended. Please sign in again.' });
});

window.addEventListener('popstate', () => useAppStore.setState({ currentScreen: screenFromUrl() }));

// Earlier versions kept school records and passwords in the browser. Remove them from every device.
for (const key of Object.keys(localStorage)) {
  if (key.startsWith('al_imam_madrasah_db_') || ['al-imam-app-storage', 'accessToken', 'userRole', 'currentUser'].includes(key)) {
    localStorage.removeItem(key);
  }
}
