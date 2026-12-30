import { useState } from 'react';
import { Activity, BookOpen, Download, Megaphone, UserCog, UserPlus, Users, Wallet } from 'lucide-react';
import { IslamicQuoteBanner } from '@/components/ArabicDecoration';
import { Avatar, Badge, Btn, Empty, ErrorNote, Filter, PageHeader, Panel, Stats, StatusBadge, Table, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { birr } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { t } from '@/lib/translations';
import type { LedgerEntry } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

export default function AdminDashboard() {
  const { students, teachers, courses, classes, overview, term, announcements } = useDataStore();
  const setScreen = useAppStore((s) => s.setScreen);
  const { lang } = useI18n();
  const { busy, error, run } = useAction();
  const [status, setStatus] = useState('');

  const due = students.reduce((a, s) => a + (s.fees?.totalFee ?? 0), 0);
  const paid = students.reduce((a, s) => a + (s.fees?.amountPaid ?? 0), 0);
  const noTeacher = courses.filter((c) => !c.teacherId).length;
  const recent = (overview?.recent ?? []).filter((r) => !status || r.status === status).slice(0, 20);
  const newest = [...students].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);

  const steps = [
    { done: Boolean(term), label: 'Create the academic year and first term', screen: 'admin_academics' },
    { done: classes.length > 0, label: 'Add your classes and sections', screen: 'admin_academics' },
    { done: teachers.length > 0, label: 'Add your teachers', screen: 'admin_teachers' },
    { done: courses.length > 0, label: 'Add courses and assign teachers', screen: 'admin_courses' },
    { done: students.length > 0, label: 'Register students', screen: 'admin_students' },
  ] as const;

  const exportAll = () =>
    run(async () => {
      const ledger = await api.get<LedgerEntry[]>('/portal/ledger');
      await exportWorkbook('School_data', {
        Students: students.map((s) => ({ ID: s.registrationNumber, Name: s.fullName, Father: s.fathersName, Class: s.className, Teacher: s.leadTeacherName, Guardian: s.guardian?.name, 'Guardian phone': s.guardian?.phone, Fee: s.fees?.totalFee, Paid: s.fees?.amountPaid, Balance: s.fees?.balance })),
        Teachers: teachers.map((x) => ({ No: x.employeeNumber, Name: x.fullName, Username: x.username, 'National ID': x.nationalId, Phone: x.phone, Salary: x.baseSalary })),
        Classes: classes.map((c) => ({ Class: c.name, Students: c.studentCount, Capacity: c.capacity, Homeroom: c.homeroomTeacherName })),
        Courses: courses.map((c) => ({ Code: c.code, Course: c.name, Class: c.className, Teacher: c.teacherName, Schedule: c.schedule, Room: c.room, Students: c.studentCount })),
        Ledger: ledger.map((e) => ({ Date: e.date, Type: e.type, Category: e.category, Description: e.description, Amount: e.amount, Reference: e.reference })),
      });
    }, 'Export downloaded', false);

  return (
    <div className="space-y-5">
      <IslamicQuoteBanner />
      <PageHeader icon={Activity} title={t('dashboard', lang)} sub={term ? `${term.name}, ${term.yearName}` : 'No active term'}>
        <Btn icon={Download} busy={busy} onClick={exportAll}>Export all data</Btn>
        <Btn kind="gold" icon={UserPlus} onClick={() => setScreen('admin_students')}>Register student</Btn>
      </PageHeader>
      <ErrorNote>{error}</ErrorNote>

      {steps.some((s) => !s.done) && (
        <Panel title="Set up the school">
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center justify-between gap-3 text-sm">
                <span className={s.done ? 'text-white/50 line-through' : 'text-white'}>{i + 1}. {s.label}</span>
                {s.done ? <Badge tone="green">Done</Badge> : <Btn small onClick={() => setScreen(s.screen)}>Open</Btn>}
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Stats
        items={[
          { label: t('totalStudents', lang), value: students.length, sub: `${students.filter((s) => s.fees && s.fees.totalFee > 0 && s.fees.balance <= 0).length} fully paid`, icon: Users, tone: 'blue' },
          { label: t('totalTeachers', lang), value: teachers.length, sub: `${birr(teachers.reduce((a, x) => a + x.baseSalary, 0))} monthly payroll`, icon: UserCog, tone: 'gold' },
          { label: t('activeCourses', lang), value: courses.length, sub: noTeacher ? `${noTeacher} without a teacher` : `in ${classes.length} class(es)`, icon: BookOpen, tone: noTeacher ? 'amber' : 'gold' },
          { label: 'Fees collected this term', value: birr(paid), sub: `of ${birr(due)}`, icon: Wallet, tone: 'green' },
          { label: t('attendancePercentage', lang), value: overview?.rate == null ? '–' : `${overview.rate}%`, sub: overview?.total ? `${overview.total} records this term` : 'No records this term', icon: Activity, tone: 'red' },
        ]}
      />

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Classes" icon={BookOpen} action={<Btn small onClick={() => setScreen('admin_academics')}>Manage</Btn>}>
          {classes.length === 0 ? <Empty>No classes yet.</Empty> : (
            <ul className="space-y-3">
              {classes.slice(0, 8).map((c) => (
                <li key={c.id} className="text-sm">
                  <div className="flex justify-between gap-3"><span className="text-white font-medium">{c.name}</span><span className="text-white/65">{c.studentCount}{c.capacity ? ` of ${c.capacity}` : ''} students</span></div>
                  {c.capacity && <div className="hifz-progress-bar mt-1.5"><div className="hifz-progress-fill" style={{ width: `${Math.min(100, (c.studentCount / c.capacity) * 100)}%` }} /></div>}
                </li>
              ))}
              {classes.length > 8 && <li className="text-xs text-white/55">and {classes.length - 8} more</li>}
            </ul>
          )}
        </Panel>
        <Panel title="Newest students" icon={Users} action={<Btn small onClick={() => setScreen('admin_students')}>See all</Btn>}>
          {newest.length === 0 ? <Empty>No students yet.</Empty> : (
            <ul className="space-y-2.5">
              {newest.map((s) => (
                <li key={s.id} className="flex items-center gap-3 text-sm">
                  <Avatar name={s.fullName} />
                  <span className="flex-1 min-w-0"><span className="block text-white font-medium truncate">{s.fullName}</span><span className="text-xs text-[#d4af37] font-mono">{s.registrationNumber}</span></span>
                  <span className="text-white/65 text-xs">{s.className}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Latest attendance" icon={Activity} action={<Filter label="Status" value={status} onChange={setStatus} options={[['', 'All records'], ['Present', 'Present'], ['Absent', 'Absent'], ['Permission', 'Permission']]} />}>
        {recent.length === 0 ? <Empty>No attendance records to show.</Empty> : (
          <Table label="Latest attendance" head={['Student', 'Course', 'Date', 'Status']}>
            {recent.map((r) => (
              <tr key={r.id}><td className="text-white font-medium">{r.studentName}</td><td>{r.courseName}</td><td className="whitespace-nowrap">{r.date}</td><td><StatusBadge status={r.status} /></td></tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel title="Announcements" icon={Megaphone} action={<Btn small onClick={() => setScreen('admin_announcements')}>Manage</Btn>}>
        {announcements.length === 0 ? <Empty>Nothing announced yet.</Empty> : (
          <ul className="space-y-2 text-sm">{announcements.slice(0, 4).map((a) => <li key={a.id} className="flex justify-between gap-3"><span className="text-white">{a.title}</span><span className="text-white/55 whitespace-nowrap">{a.date}</span></li>)}</ul>
        )}
      </Panel>
    </div>
  );
}
