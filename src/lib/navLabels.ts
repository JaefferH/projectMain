import type { Screen } from '@/store/useAppStore';
import type { Lang } from './i18n';

const LABELS: Partial<Record<Screen, Record<Lang, string>>> = {
  admin_dashboard: { en: 'Dashboard', am: 'ዳሽቦርድ', ar: 'لوحة القيادة' },
  admin_students: { en: 'Students & Guardians', am: 'ተማሪዎች እና አሳዳጊዎች', ar: 'الطلاب وأولياء الأمور' },
  admin_teachers: { en: 'Teachers & Payroll', am: 'መምህራን እና ደመወዝ', ar: 'المعلمون والرواتب' },
  admin_academics: { en: 'Academic Setup', am: 'የትምህርት ዓመት እና ክፍሎች', ar: 'السنة الدراسية والفصول' },
  admin_courses: { en: 'Courses', am: 'ኮርሶች', ar: 'المواد' },
  admin_attendance: { en: 'Student Attendance', am: 'የተማሪዎች መገኘት', ar: 'حضور الطلاب' },
  admin_grades: { en: 'Grades & Results', am: 'ውጤቶች', ar: 'الدرجات والنتائج' },
  admin_teacher_attendance: { en: 'Teacher Attendance', am: 'የመምህራን መገኘት', ar: 'حضور المعلمين' },
  admin_finance: { en: 'Finance & Ledger', am: 'የገንዘብ መዝገብ', ar: 'السجل المالي' },
  admin_announcements: { en: 'Announcements', am: 'ማስታወቂያዎች', ar: 'الإعلانات' },
  admin_telegram: { en: 'Telegram Messages', am: 'የቴሌግራም መልዕክቶች', ar: 'رسائل تيليجرام' },
  admin_semester_closure: { en: 'Term Closure', am: 'የሴሚስተር መዝጊያ', ar: 'إغلاق الفصل الدراسي' },
  admin_closed_terms: { en: 'Closed Terms', am: 'የተዘጉ ሴሚስተሮች', ar: 'الفصول المغلقة' },
  admin_roster: { en: 'Administrators', am: 'አስተዳዳሪዎች', ar: 'المشرفون' },
  teacher_dashboard: { en: 'Dashboard', am: 'ዳሽቦርድ', ar: 'لوحة القيادة' },
  teacher_roster: { en: 'My Students', am: 'ተማሪዎቼ', ar: 'طلابي' },
  teacher_attendance: { en: 'Attendance', am: 'መገኘት', ar: 'الحضور' },
  teacher_gradebook: { en: 'Gradebook', am: 'የውጤት መዝገብ', ar: 'سجل الدرجات' },
  teacher_schedule: { en: 'My Schedule', am: 'የእኔ መርሃ ግብር', ar: 'جدولي' },
  teacher_salary: { en: 'My Salary', am: 'የደመወዝ መዝገብ', ar: 'سجل الراتب' },
  student_dashboard: { en: 'Dashboard', am: 'ዳሽቦርድ', ar: 'لوحة القيادة' },
  student_grades: { en: 'My Grades', am: 'ውጤቶቼ', ar: 'درجاتي' },
  student_attendance: { en: 'My Attendance', am: 'የእኔ መገኘት', ar: 'حضوري' },
  student_timetable: { en: 'My Timetable', am: 'የእኔ መርሃ ግብር', ar: 'جدولي' },
  student_fees: { en: 'My Fees', am: 'የትምህርት ክፍያ', ar: 'الرسوم الدراسية' },
  account_settings: { en: 'Account Settings', am: 'የሒሳብ ቅንብሮች', ar: 'إعدادات الحساب' },
};

export const navLabel = (screen: Screen, lang: Lang) => LABELS[screen]?.[lang] ?? screen;
