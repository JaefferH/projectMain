/** What the API returns. Mirrors server/src/portal. */
export type Role = 'admin' | 'teacher' | 'student';
export type Status = 'Present' | 'Absent' | 'Permission';
export type PayMethod = 'CASH' | 'BANK_TRANSFER' | 'MOBILE_MONEY';
export type Slot = 'quiz1' | 'quiz2' | 'midExam' | 'finalExam';

export interface Me {
  id: string;
  name: string;
  username: string;
  role: Role;
  isSuper: boolean;
  mustChangePassword: boolean;
  profile: {
    fullName: string;
    fathersName: string;
    mothersName: string | null;
    gender: 'MALE' | 'FEMALE' | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
}

export interface Guardian {
  name: string;
  relationship: string;
  phone: string | null;
  telegramChatId: string | null;
  telegramLinked: boolean;
}

export interface Fees {
  totalFee: number;
  amountPaid: number;
  previousBalance: number;
  balance: number;
}

export interface Student {
  id: string;
  registrationNumber: string;
  username: string;
  fullName: string;
  fathersName: string;
  mothersName: string | null;
  gender: 'MALE' | 'FEMALE' | null;
  phone: string | null;
  address: string | null;
  admissionDate: string | null;
  active: boolean;
  createdAt: string;
  classId: string | null;
  className: string | null;
  grade: string | null;
  section: string | null;
  /** The class they were in when the previous school year ended. */
  lastYearClassName: string | null;
  leadTeacherId: string | null;
  leadTeacherName: string | null;
  guardian: Guardian | null;
  /** Null for teachers, who don't see families' finances. */
  fees: Fees | null;
}

export interface SalaryPaid {
  period: string;
  amount: number;
  method: PayMethod | null;
  reference: string | null;
  paidOn: string | null;
}

export interface Teacher {
  id: string;
  employeeNumber: string | null;
  username: string;
  fullName: string;
  fathersName: string;
  mothersName: string | null;
  nationalId: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  telegramChatId: string | null;
  telegramLinked: boolean;
  baseSalary: number;
  active: boolean;
  courseIds: string[];
  salaries: SalaryPaid[];
}

export interface Admin {
  id: string;
  employeeNumber: string | null;
  fullName: string;
  fathersName: string;
  mothersName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  username: string;
  isSuper: boolean;
  lastLoginAt: string | null;
}

export interface SchoolClass {
  id: string;
  name: string;
  grade: string;
  section: string | null;
  capacity: number | null;
  yearId: string;
  yearName: string;
  studentCount: number;
  courseCount: number;
  homeroomTeacherId: string | null;
  homeroomTeacherName: string | null;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  description: string | null;
  classId: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null;
  termId: string;
  termName: string;
  schedule: string | null;
  room: string | null;
  studentCount: number;
}

export type TermType = 'SEMESTER_1' | 'SEMESTER_2' | 'TRIMESTER_1' | 'TRIMESTER_2' | 'TRIMESTER_3' | 'QUARTER_1' | 'QUARTER_2' | 'QUARTER_3' | 'QUARTER_4' | 'SUMMER';
export interface Term {
  id: string;
  name: string;
  type: TermType;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  closedAt: string | null;
}
export interface Year {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  terms: Term[];
}

export interface Grade {
  studentId: string;
  courseId: string;
  courseName: string;
  termId: string;
  scores: Record<Slot, number | null>;
  total: number;
  complete: boolean;
  comment: string;
}

export interface OwnAttendance {
  id: string;
  date: string;
  termId: string;
  courseName: string;
  status: Status;
}

export type Audience = 'ALL' | 'TEACHER' | 'STUDENT';
export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: string;
  audience: Audience;
  classId: string | null;
  eventDate: string | null;
  expiresOn: string | null;
  date: string;
}

export interface Overview {
  rate: number | null;
  total: number;
  recent: { id: string; studentName: string; courseName: string; date: string; status: Status }[];
}

export interface PortalData {
  term: { id: string; name: string; yearId: string; yearName: string } | null;
  years: Year[];
  classes: SchoolClass[];
  students: Student[];
  teachers: Teacher[];
  admins: Admin[];
  courses: Course[];
  grades: Grade[];
  attendance: OwnAttendance[];
  announcements: Announcement[];
  overview: Overview | null;
}

export interface LedgerEntry {
  id: string;
  source: 'revenue' | 'expense' | 'fee' | 'salary';
  type: 'Income' | 'Outcome';
  category: string;
  description: string;
  amount: number;
  date: string;
  reference: string | null;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  amount: number;
  method: PayMethod;
  date: string;
  notes: string | null;
}

export interface StudentRecord {
  student: Student;
  terms: {
    termId: string;
    termName: string;
    className: string;
    closed: boolean;
    attendance: { present: number; absent: number; permission: number; total: number };
    grades: Grade[];
    fees: { total: number; paid: number; payments: Receipt[] } | null;
  }[];
}

/** A whole closed term, read-only. */
export interface TermArchive {
  term: { id: string; name: string; yearName: string; startDate: string; endDate: string; closedAt: string };
  classes: { id: string; name: string; homeroomTeacherName: string | null }[];
  courses: { id: string; name: string; classId: string; className: string; teacherName: string | null }[];
  students: ArchivedStudent[];
}
export interface ArchivedStudent {
  id: string;
  registrationNumber: string;
  fullName: string;
  fathersName: string;
  gender: 'MALE' | 'FEMALE' | null;
  classId: string;
  className: string;
  /** Left the school before the term was closed. */
  left: boolean;
  /** Mean total of the courses with every mark entered. */
  average: number | null;
  marks: 'complete' | 'incomplete' | 'none';
  /** Scores are in the order of SLOTS. Only counted results are part of the average. */
  results: { courseId: string; scores: (number | null)[]; total: number; complete: boolean; counted: boolean }[];
  attendance: { present: number; absent: number; permission: number; total: number };
  fees: { total: number; paid: number; balance: number; payments: Omit<Receipt, 'id' | 'notes'>[] };
}

export interface Credentials {
  username: string;
  password: string;
}
