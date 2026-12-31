import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CalendarCheck, Download, Eye, GraduationCap, Users, Wallet } from 'lucide-react';
import StudentDossier from '@/components/StudentDossier';
import { Badge, Btn, Empty, ErrorNote, Filter, IconBtn, Loading, PageHeader, Panel, SearchBox, Stats, Table, useAction, usePages } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { exportWorkbook, fileName } from '@/lib/exportWorkbook';
import { METHODS, SLOTS, birr, matches } from '@/lib/format';
import type { ArchivedStudent, TermArchive } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

const MARKS: Record<ArchivedStudent['marks'], string> = { complete: 'Complete', incomplete: 'Some marks missing', none: 'No marks' };
const total = (list: ArchivedStudent[], pick: (s: ArchivedStudent) => number) => Math.round(list.reduce((a, s) => a + pick(s), 0) * 100) / 100;

/** The figures of a class, or of the whole term. */
function summary(list: ArchivedStudent[]) {
  const graded = list.filter((s) => s.average !== null);
  const marked = total(list, (s) => s.attendance.total);
  return {
    average: graded.length ? Math.round((total(graded, (s) => s.average!) / graded.length) * 10) / 10 : null,
    attendance: marked ? Math.round((total(list, (s) => s.attendance.present) / marked) * 100) : null,
    billed: total(list, (s) => s.fees.total),
    paid: total(list, (s) => s.fees.paid),
    owed: total(list, (s) => s.fees.balance),
  };
}
const attendanceRate = (s: ArchivedStudent) => (s.attendance.total ? Math.round((s.attendance.present / s.attendance.total) * 100) : null);
const percent = (n: number | null) => (n === null ? '–' : `${n}%`);

async function download({ term, classes, courses }: TermArchive, list: ArchivedStudent[], className?: string) {
  const comments = new Map<string, string>();
  for (let page = 0, more = true; more; page++) {
    const part = await api.get<{ comments: { studentId: string; courseId: string; comment: string }[]; more: boolean }>(`/portal/terms/${term.id}/archive/comments?page=${page}`);
    for (const c of part.comments) comments.set(`${c.studentId}|${c.courseId}`, c.comment);
    more = part.more;
  }
  const courseOf = new Map(courses.map((c) => [c.id, c]));
  const counted = (s: ArchivedStudent) => new Map(s.results.filter((r) => r.counted).map((r) => [courseOf.get(r.courseId)!.name, r]));
  const taught = new Set(list.map((s) => s.classId));
  const subjects = [...new Set([...courses.filter((c) => taught.has(c.classId)).map((c) => c.name), ...list.flatMap((s) => [...counted(s).keys()])])].sort();
  const who = (s: ArchivedStudent) => ({ Class: s.className, 'Student ID': s.registrationNumber, Student: s.fullName });

  await exportWorkbook(fileName(term.name, term.yearName, className), {
    Classes: classes.filter((c) => !className || c.name === className).map((c) => {
      const students = list.filter((s) => s.classId === c.id);
      const sums = summary(students);
      return { Class: c.name, 'Homeroom teacher': c.homeroomTeacherName, Students: students.length, 'Average /100': sums.average, 'Attendance %': sums.attendance, 'Fees billed': sums.billed, 'Fees paid': sums.paid, 'Still owed': sums.owed };
    }),
    Students: list.map((s) => {
      const results = counted(s);
      return {
        ...who(s), "Father's name": s.fathersName, Gender: s.gender === 'MALE' ? 'Male' : s.gender === 'FEMALE' ? 'Female' : null,
        ...Object.fromEntries(subjects.map((name) => [`${name} /100`, results.get(name)?.total ?? null])),
        'Average /100': s.average, Marks: MARKS[s.marks],
        Present: s.attendance.present, Absent: s.attendance.absent, Permission: s.attendance.permission, 'Attendance %': attendanceRate(s),
        'Fees billed': s.fees.total, 'Fees paid': s.fees.paid, 'Still owed': s.fees.balance, 'Left during term': s.left ? 'Yes' : null,
      };
    }),
    Results: list.flatMap((s) => s.results.map((r) => {
      const course = courseOf.get(r.courseId)!;
      return {
        ...who(s), Course: course.name, 'Course class': course.className, Teacher: course.teacherName,
        ...Object.fromEntries(SLOTS.map((slot, i) => [`${slot.label} /${slot.max}`, r.scores[i]])),
        'Total /100': r.total, 'All marks entered': r.complete ? 'Yes' : 'No', Comment: comments.get(`${s.id}|${r.courseId}`) ?? null,
      };
    })),
    Payments: list.flatMap((s) => s.fees.payments.map((p) => ({ ...who(s), Receipt: p.receiptNumber, Date: p.date, Method: METHODS[p.method] ?? p.method, Amount: p.amount }))),
  });
}

function Archived({ archive }: { archive: TermArchive }) {
  const { classes, courses, students } = archive;
  const { busy, error, run } = useAction();
  const [classId, setClassId] = useState('');
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<string | null>(null);

  const group = useMemo(() => students.filter((s) => !classId || s.classId === classId), [students, classId]);
  const list = group.filter((s) => matches(search, s.fullName, s.registrationNumber, s.fathersName));
  const { shown, pager, setPage } = usePages(list);
  const chosen = classes.find((c) => c.id === classId);
  const classCourses = courses.filter((c) => c.classId === classId);
  const nameOf = useMemo(() => new Map(courses.map((c) => [c.id, c.name])), [courses]);
  const sums = summary(group);
  const choose = (id: string) => { setClassId(id); setPage(1); };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Filter label="Class" value={classId} onChange={choose} options={[['', 'All classes'], ...classes.map((c): [string, string] => [c.id, c.name])]} />
        <Btn kind="gold" icon={Download} busy={busy} disabled={!group.length} onClick={() => run(() => download(archive, group, chosen?.name), undefined, false)}>
          Download Excel{chosen ? ` for ${chosen.name}` : ''}
        </Btn>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <Stats
        items={[
          { label: 'Students', value: group.length, sub: chosen ? chosen.name : `in ${classes.length} classes`, icon: Users, tone: 'green' },
          { label: 'Average result', value: sums.average ?? '–', sub: 'out of 100', icon: GraduationCap, tone: 'gold' },
          { label: 'Attendance', value: percent(sums.attendance), icon: CalendarCheck, tone: 'blue' },
          { label: 'Fees paid', value: birr(sums.paid), sub: `${birr(sums.owed)} still owed today`, icon: Wallet, tone: 'amber' },
        ]}
      />

      {!chosen && classes.length > 0 && (
        <Panel title="Classes">
          <Table label="Classes" head={['Class', 'Homeroom teacher', ...['Students', 'Average', 'Attendance', 'Fees paid', 'Still owed'].map((label) => ({ label, end: true }))]}>
            {classes.map((c) => {
              const inClass = students.filter((s) => s.classId === c.id);
              const row = summary(inClass);
              return (
                <tr key={c.id}>
                  <td><button type="button" onClick={() => choose(c.id)} className="font-semibold text-white hover:text-[#d4af37] underline underline-offset-4 decoration-white/25">{c.name}</button></td>
                  <td>{c.homeroomTeacherName ?? '–'}</td>
                  <td className="text-end tabular-nums">{inClass.length}</td>
                  <td className="text-end tabular-nums font-bold text-[#d4af37]">{row.average ?? '–'}</td>
                  <td className="text-end tabular-nums">{percent(row.attendance)}</td>
                  <td className="text-end tabular-nums whitespace-nowrap">{birr(row.paid)}</td>
                  <td className="text-end tabular-nums whitespace-nowrap">{birr(row.owed)}</td>
                </tr>
              );
            })}
          </Table>
        </Panel>
      )}

      <Panel title={chosen ? `Students in ${chosen.name}` : 'All students'}>
        <div className="space-y-4">
          <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name or student ID" />
          {shown.length === 0 ? <Empty>{group.length ? 'No student matches.' : 'No students were in this term.'}</Empty> : (
            <Table
              label="Students"
              head={['Student', ...(chosen ? classCourses.map((c) => ({ label: c.name, end: true })) : ['Class']), { label: 'Average', end: true }, 'Marks', { label: 'Attendance', end: true }, { label: 'Fees paid', end: true }, { label: 'Still owed', end: true }, { label: '', end: true }]}
            >
              {shown.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="block font-semibold text-white">{s.fullName}</span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-[#d4af37]"><span className="font-mono">{s.registrationNumber}</span>{s.left && <Badge tone="grey">Left during term</Badge>}</span>
                  </td>
                  {chosen ? classCourses.map((c) => {
                    const r = s.results.find((x) => x.counted && nameOf.get(x.courseId) === c.name);
                    return <td key={c.id} className={`text-end tabular-nums ${r?.complete && r.total < 50 ? 'text-red-300' : ''}`}>{r ? r.total : '–'}{r && !r.complete && <span title="Some marks missing">*</span>}</td>;
                  }) : <td className="whitespace-nowrap">{s.className}</td>}
                  <td className="text-end tabular-nums font-bold text-[#d4af37]">{s.average ?? '–'}</td>
                  <td><Badge tone={s.marks === 'complete' ? 'green' : s.marks === 'incomplete' ? 'amber' : 'grey'}>{MARKS[s.marks]}</Badge></td>
                  <td className="text-end tabular-nums">{percent(attendanceRate(s))}</td>
                  <td className="text-end tabular-nums whitespace-nowrap">{birr(s.fees.paid)}</td>
                  <td className="text-end tabular-nums whitespace-nowrap">{birr(s.fees.balance)}</td>
                  <td className="text-end"><IconBtn label={`View ${s.fullName}`} icon={Eye} onClick={() => setViewing(s.id)} /></td>
                </tr>
              ))}
            </Table>
          )}
          {pager}
          <p className="text-xs text-white/60">The average counts courses with every mark entered. {chosen && '* means some marks are missing. '}Fees include payments made after the term closed.</p>
        </div>
      </Panel>
      <StudentDossier readOnly studentId={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

/** Whole closed terms, to read and download. Nothing on this page can change a record. */
export default function ClosedTerms() {
  const years = useDataStore((s) => s.years);
  const setScreen = useAppStore((s) => s.setScreen);
  const closed = years
    .flatMap((y) => y.terms.filter((t) => t.closedAt).map((t) => ({ id: t.id, label: `${t.name}, ${y.name}`, startDate: t.startDate })))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  const [wanted, setWanted] = useState('');
  const termId = wanted || closed[0]?.id;
  const [archive, setArchive] = useState<TermArchive | null>(null);
  const [error, setError] = useState('');

  const read = useCallback(() => {
    let stale = false;
    setArchive(null);
    setError('');
    if (termId) {
      api.get<TermArchive>(`/portal/terms/${termId}/archive`).then((a) => { if (!stale) setArchive(a); }, (e) => { if (!stale) setError((e as Error).message); });
    }
    return () => { stale = true; };
  }, [termId]);
  useEffect(read, [read]);

  return (
    <div className="space-y-5">
      <PageHeader icon={Archive} title="Closed Terms" sub={archive ? `Closed on ${archive.term.closedAt}. You can read and download these records, but not change them.` : 'Read and download the records of finished terms'}>
        {closed.length > 0 && <Filter label="Closed term" value={termId} onChange={setWanted} options={closed.map((t): [string, string] => [t.id, t.label])} />}
      </PageHeader>
      {!termId ? (
        <div className="glass-card"><Empty action={<Btn onClick={() => setScreen('admin_semester_closure')}>Open Term Closure</Btn>}>No term has been closed yet. After you close one, all its classes, results, attendance and fees appear here.</Empty></div>
      ) : error ? (
        <><ErrorNote>{error}</ErrorNote><Btn onClick={read}>Try again</Btn></>
      ) : archive ? <Archived key={archive.term.id} archive={archive} /> : <Loading />}
    </div>
  );
}
