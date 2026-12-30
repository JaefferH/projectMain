import type { Audience, PayMethod, Slot, TermType } from './types';

export const birr = (n: number) => `ETB ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** Today's date where the user is, as YYYY-MM-DD. */
export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const periodName = (period: string) => `${MONTHS[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`;

export const METHODS: Record<PayMethod, string> = { CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', MOBILE_MONEY: 'Mobile money' };
export const AUDIENCES: Record<Audience, string> = { ALL: 'Everyone', TEACHER: 'Teachers', STUDENT: 'Students' };
export const TERM_TYPES: Record<TermType, string> = {
  SEMESTER_1: 'Semester 1',
  SEMESTER_2: 'Semester 2',
  TRIMESTER_1: 'Trimester 1',
  TRIMESTER_2: 'Trimester 2',
  TRIMESTER_3: 'Trimester 3',
  QUARTER_1: 'Quarter 1',
  QUARTER_2: 'Quarter 2',
  QUARTER_3: 'Quarter 3',
  QUARTER_4: 'Quarter 4',
  SUMMER: 'Summer',
};
export const SLOTS: { key: Slot; label: string; max: number }[] = [
  { key: 'quiz1', label: 'Quiz 1', max: 15 },
  { key: 'quiz2', label: 'Quiz 2', max: 15 },
  { key: 'midExam', label: 'Mid exam', max: 30 },
  { key: 'finalExam', label: 'Final exam', max: 40 },
];

export const matches = (query: string, ...fields: (string | null | undefined)[]) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = fields.join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
};
