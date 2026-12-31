import React from 'react';
import { toast } from 'sonner';
import { useAppStore, type Screen } from '../../store/useAppStore';
import { useDataStore } from '../../store/useDataStore';
import { languages, useI18n } from '../../lib/i18n';
import { navLabel } from '../../lib/navLabels';
import { t } from '../../lib/translations';
import { 
  LayoutDashboard, Users, GraduationCap, BookOpen, Calendar, BookCheck, ScrollText, 
  LogOut, Menu, X, Globe, Settings, MessageSquare, Briefcase, FileArchive, Shield, Landmark, Plus, CalendarRange, Megaphone, Award, Archive
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ScripturalBanner from './ScripturalBanner';
import { ArabicCalligraphyBg, ArabicPatternBg } from '../ArabicDecoration';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const { user, currentScreen, setScreen, logout } = useAppStore();
  const term = useDataStore((s) => s.term);
  const { lang, setLang, dir } = useI18n();
  const rtlMode = dir === 'rtl';
  const userRole = user?.role ?? 'student';

  const signOut = () => logout().catch((e) => toast.error(e.message));
  
  const [isMobile, setIsMobile] = React.useState(typeof window !== 'undefined' ? window.innerWidth < 1024 : false);
  const [sidebarOpen, setSidebarOpen] = React.useState(typeof window !== 'undefined' ? window.innerWidth >= 1024 : true);

  const wasMobile = React.useRef(isMobile);

  React.useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 1024;
      setIsMobile(mobile);
      // A phone keyboard also fires resize, so act only when the layout really changes.
      if (mobile !== wasMobile.current) setSidebarOpen(!mobile);
      wasMobile.current = mobile;
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleNavClick = (screenId: Screen) => {
    setScreen(screenId);
    if (isMobile) {
      setSidebarOpen(false);
    }
  };

  const menus: Record<string, { id: Screen; icon: typeof Users }[]> = {
    admin: [
      { id: 'admin_dashboard', icon: LayoutDashboard },
      { id: 'admin_students', icon: Users },
      { id: 'admin_teachers', icon: Briefcase },
      { id: 'admin_academics', icon: CalendarRange },
      { id: 'admin_courses', icon: BookOpen },
      { id: 'admin_attendance', icon: BookCheck },
      { id: 'admin_grades', icon: Award },
      { id: 'admin_teacher_attendance', icon: BookCheck },
      { id: 'admin_finance', icon: Landmark },
      { id: 'admin_announcements', icon: Megaphone },
      { id: 'admin_telegram', icon: MessageSquare },
      { id: 'admin_semester_closure', icon: FileArchive },
      { id: 'admin_closed_terms', icon: Archive },
      { id: 'admin_roster', icon: Shield },
    ],
    teacher: [
      { id: 'teacher_dashboard', icon: LayoutDashboard },
      { id: 'teacher_roster', icon: Users },
      { id: 'teacher_attendance', icon: BookCheck },
      { id: 'teacher_gradebook', icon: GraduationCap },
      { id: 'teacher_schedule', icon: Calendar },
      { id: 'teacher_salary', icon: ScrollText },
    ],
    student: [
      { id: 'student_dashboard', icon: LayoutDashboard },
      { id: 'student_grades', icon: GraduationCap },
      { id: 'student_attendance', icon: BookCheck },
      { id: 'student_timetable', icon: Calendar },
      { id: 'student_fees', icon: Landmark },
    ],
  };
  const menuItems = menus[userRole].map((item) => ({ ...item, label: navLabel(item.id, lang) }));
  const settingsLabel = navLabel('account_settings', lang);

  return (
    <div
      className={`dark flex h-screen overflow-hidden ${rtlMode ? 'font-arabic' : 'font-sans'} relative bg-[#021a12] text-white`}
    >
      {/* ── Global Background: Portal Islamic Luxury Theme ── */}
      <div className="absolute inset-0 z-0 bg-[#021a12]">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat opacity-20"
          style={{ backgroundImage: 'url("/5877690125452512689_120.jpg")' }}
        />
        {/* Dark green overlay */}
        <div className="absolute inset-0 bg-[#021a12]/80 backdrop-blur-md" />
        {/* Arabic Calligraphy Watermarks Overlay */}
        <ArabicCalligraphyBg density="medium" />
        {/* Islamic Star Grid Pattern Overlay */}
        <ArabicPatternBg />
        {/* Subtle vignette for depth */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,transparent_40%,rgba(2,15,10,0.85)_100%)]" />
      </div>

      {/* Mobile Backdrop Overlay */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 animate-in fade-in duration-200"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────────────── */}
      <AnimatePresence mode="wait">
        {sidebarOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 280, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className={`${isMobile ? 'fixed top-0 bottom-0 start-0 z-40 shadow-2xl' : 'relative z-20'} flex flex-col shrink-0 glass-sidebar overflow-hidden `}
          >
            {/* Arabic Calligraphy Watermark in Sidebar */}
            <ArabicCalligraphyBg density="heavy" />

            {/* Gold top-border shimmer accent */}
            <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-[#d4af37] to-transparent z-10" />

            {/* Logo Area */}
            <div className="h-20 flex items-center justify-between border-b border-[#d4af37]/20 shrink-0 px-4">
              <h1 className="text-[#d4af37] font-bold leading-tight truncate px-2 text-sm md:text-base font-arabic drop-shadow-md">
                {t('title', lang)}
              </h1>
              {isMobile && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close menu"
                  className="p-1.5 rounded-lg text-emerald-300 hover:text-white"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {/* Navigation Menu Items */}
            <nav aria-label="Portal" className="flex-1 overflow-y-auto py-6 px-3 space-y-2">
              {menuItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentScreen === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id as Screen)}
                    className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer text-start ${
                      isActive
                        ? 'btn-gold font-bold shadow-[0_0_20px_rgba(16,185,129,0.3)] scale-[1.02] text-white'
                        : 'text-emerald-100/90 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon size={19} className={`shrink-0 ${isActive ? 'text-[#042c22]' : 'text-[#d4af37]'}`} />
                    <span className="text-xs md:text-sm font-medium tracking-wide leading-snug">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Bottom: Account Settings + Logout */}
            <div className="p-4 border-t border-[#d4af37]/20 space-y-2">
              {/* Account Settings */}
              <button
                onClick={() => handleNavClick('account_settings')}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-200 cursor-pointer ${
                  currentScreen === 'account_settings'
                    ? 'bg-gradient-to-r from-[#10b981] to-[#047857] text-white font-bold shadow-[0_0_20px_rgba(16,185,129,0.4)] scale-[1.02]'
                    : 'text-[#6ee7b7] hover:bg-[#10b981]/20 hover:text-[#34d399] font-bold'
                }`}
              >
                <Settings size={18} className={currentScreen === 'account_settings' ? 'text-white' : 'text-[#6ee7b7]'} />
                <span className="text-xs font-extrabold text-[#6ee7b7]">{settingsLabel}</span>
              </button>

              {/* User identity chip */}
              <div className="flex items-center gap-3 px-3 py-2 bg-black/20 rounded-xl border border-white/5">
                <div className="w-8 h-8 rounded-lg bg-[#d4af37]/20 border border-[#d4af37]/40 flex items-center justify-center text-[#d4af37] font-bold text-xs shrink-0">
                  {(user?.name?.[0] ?? '?').toUpperCase()}
                </div>
                <span className="text-white/60 text-xs font-medium truncate">{user?.name}</span>
              </div>

              {/* Logout */}
              <button
                onClick={signOut}
                className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-red-400 hover:bg-red-500/15 transition-all text-xs font-bold cursor-pointer border border-red-500/20"
              >
                <LogOut size={18} />
                <span>{t('logout', lang)}</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* ── Main Content Area ──────────────────────────────────────── */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">

        {/* Header (Sticky Top Navbar) */}
        <header
          className="h-20 flex items-center justify-between px-4 sm:px-6 shrink-0 z-10 glass-navbar"
        >
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white/80 hover:text-white transition-colors cursor-pointer"
              title="Menu"
              aria-label="Menu"
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/40 flex items-center justify-center text-[#d4af37] font-bold shadow-[0_0_15px_rgba(212,175,55,0.25)]">
                <Landmark size={20} className="text-[#d4af37]" />
              </div>
              <div className="hidden sm:block">
                <h2 className="text-base font-extrabold leading-tight font-arabic drop-shadow-sm text-[#d4af37] gold-title">
                  {t('title', lang)}
                </h2>
                <div className="flex items-center gap-2 mt-0.5">
                  {term ? (
                    <>
                      <span className="gold-badge px-2 py-0.5 rounded-full text-[11px]">{term.yearName}</span>
                      <span className="emerald-badge px-2 py-0.5 rounded-full text-[11px]">{term.name}</span>
                    </>
                  ) : (
                    <span className="gold-badge px-2 py-0.5 rounded-full text-[11px]">No active term</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Action: Register Student */}
            {userRole === 'admin' && currentScreen !== 'admin_students' && (
              <button
                onClick={() => setScreen('admin_students')}
                className="hidden lg:flex items-center gap-2 bg-gradient-to-r from-[#10b981] to-[#059669] text-white text-xs font-bold px-4 py-2 rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.3)] hover:scale-105 transition-all cursor-pointer border border-emerald-400/30"
              >
                <Plus size={16} />
                <span>Register Student</span>
              </button>
            )}

            {/* Language Switcher */}
            <label className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 border border-white/15 bg-black/20 text-[#d4af37]">
              <Globe size={15} aria-hidden />
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as typeof lang)}
                className="bg-transparent text-xs font-bold text-white outline-none [&>option]:bg-[#042f22]"
              >
                {languages.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
            </label>

            {/* User Role Badge */}
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider hidden sm:inline-flex items-center gap-1 ${
              userRole === 'admin' ? 'gold-badge' : userRole === 'teacher' ? 'emerald-badge' : 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
            }`}>
              <Shield size={12} />
              {userRole}
            </span>

            {/* User Avatar */}
            <button
              type="button"
              onClick={() => setScreen('account_settings')}
              aria-label={settingsLabel}
              className="w-10 h-10 rounded-xl bg-[#d4af37]/20 flex items-center justify-center text-[#d4af37] font-bold border border-[#d4af37]/40 shadow-sm text-sm cursor-pointer hover:border-[#d4af37] transition-all"
              title="Account Settings"
            >
              {(user?.name?.[0] ?? '?').toUpperCase()}
            </button>
          </div>
        </header>

        {/* Scrollable Main Content */}
        <main id="portal-main" className="flex-1 overflow-auto p-4 sm:p-6">
          <div className="max-w-7xl mx-auto space-y-5">
            {/* Dashboards already open with a quote of their own */}
            {!currentScreen.endsWith('_dashboard') && <ScripturalBanner />}

            {/* Child content */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              key={currentScreen}
            >
              {children}
            </motion.div>
          </div>

          {/* Portal Footer */}
          <footer className="mt-10 pb-4 text-center opacity-30">
            <p className="text-white/60 text-[10px] tracking-wider font-semibold">
              Al Imam Hassan Mosque &amp; Madrasah • System Portal
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
