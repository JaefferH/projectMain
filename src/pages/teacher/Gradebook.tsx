import { useCallback, useEffect, useState } from 'react';
import { Download, GraduationCap, Save } from 'lucide-react';
import { INPUT } from '@/components/SlideModal';
import { Badge, Btn, Empty, ErrorNote, Filter, Loading, PageHeader, Stats, Table, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { SLOTS } from '@/lib/format';
import type { Grade, Slot } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

type Row = Record<Slot | 'comment', string>;
const EMPTY: Row = { quiz1: '', quiz2: '', midExam: '', finalExam: '', comment: '' };
const total = (r: Row) => Math.round(SLOTS.reduce((a, s) => a + Number(r[s.key] || 0), 0) * 100) / 100;
const complete = (r: Row) => SLOTS.every((s) => r[s.key] !== '');

/** Used by teachers for their own courses, and by administrators for any course. */
export default function Gradebook() {
  const { courses, students } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const [chosen, setCourseId] = useState('');
  const course = courses.find((c) => c.id === chosen) ?? courses[0];
  const courseId = course?.id;
  const [rows, setRows] = useState<Record<string, Row> | null>(null);
  const [changed, setChanged] = useState(false);
  const [readError, setReadError] = useState('');

  const show = (grades: Grade[]) => {
    setRows(Object.fromEntries(grades.map((g) => [g.studentId, { ...Object.fromEntries(SLOTS.map((s) => [s.key, g.scores[s.key]?.toString() ?? ''])), comment: g.comment } as Row])));
    setChanged(false);
  };
  const read = useCallback(async () => {
    if (!courseId) return;
    setRows(null);
    setReadError('');
    clearError();
    try {
      show(await api.get<Grade[]>(`/portal/grades?courseId=${courseId}`));
    } catch (e) {
      setReadError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);
  useEffect(() => void read(), [read]);

  const list = students.filter((s) => s.classId === course?.classId);
  const rowOf = (id: string) => rows?.[id] ?? EMPTY;
  const done = list.filter((s) => complete(rowOf(s.id)));
  const edit = (id: string, key: keyof Row, value: string) => {
    setRows({ ...rows, [id]: { ...rowOf(id), [key]: value } });
    setChanged(true);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const records = list.map((s) => {
      const r = rowOf(s.id);
      return { studentId: s.id, comment: r.comment, ...Object.fromEntries(SLOTS.map((x) => [x.key, r[x.key] === '' ? null : Number(r[x.key])])) };
    });
    const saved = await run(() => api.put<Grade[]>('/portal/grades', { courseId, records }), 'Grades saved', false);
    if (saved) show(saved);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={GraduationCap} title="Assessments & Gradebook" sub={course ? `${course.name}, ${course.className}` : undefined}>
        {course && <Filter label="Course" value={course.id} onChange={setCourseId} options={courses.map((c) => [c.id, `${c.name}, ${c.className}`])} />}
        {course && rows && <Btn icon={Download} onClick={() => exportWorkbook(`Grades_${course.name}`, { Grades: list.map((s) => ({ ID: s.registrationNumber, Name: s.fullName, ...Object.fromEntries(SLOTS.map((x) => [x.label, rowOf(s.id)[x.key]])), Total: total(rowOf(s.id)), Comment: rowOf(s.id).comment })) })}>Export</Btn>}
      </PageHeader>
      <ErrorNote>{readError || error}</ErrorNote>
      {!course ? <div className="glass-card"><Empty>There are no courses this term yet.</Empty></div> : !rows && !readError ? <Loading /> : list.length === 0 ? <div className="glass-card"><Empty>No students in {course.className} yet.</Empty></div> : rows && (
        <>
          <Stats
            items={[
              { label: 'Students', value: list.length, icon: GraduationCap, tone: 'blue' },
              { label: 'Fully graded', value: `${done.length} of ${list.length}`, icon: Save, tone: 'gold' },
              { label: 'Class average', value: done.length ? Math.round((done.reduce((a, s) => a + total(rowOf(s.id)), 0) / done.length) * 10) / 10 : '–', sub: 'Fully graded students', icon: GraduationCap, tone: 'green' },
            ]}
          />
          <form onSubmit={save} className="glass-card p-4 sm:p-5 space-y-4">
            <Table label="Gradebook" head={['Student', ...SLOTS.map((s) => `${s.label} /${s.max}`), { label: 'Total', end: true }, 'Comment']}>
              {list.map((s) => {
                const r = rowOf(s.id);
                return (
                  <tr key={s.id}>
                    <td className="min-w-40"><span className="block text-white font-medium">{s.fullName}</span><span className="text-xs text-[#d4af37] font-mono">{s.registrationNumber}</span></td>
                    {SLOTS.map((x) => (
                      <td key={x.key}>
                        <input
                          type="number" inputMode="decimal" min="0" max={x.max} step="0.01" aria-label={`${x.label} for ${s.fullName}`}
                          value={r[x.key]} onChange={(e) => edit(s.id, x.key, e.target.value)} className={`${INPUT} !w-20 !px-2 text-center`}
                        />
                      </td>
                    ))}
                    <td className="text-end font-bold text-[#d4af37] tabular-nums">{total(r)}{!complete(r) && <span className="block text-[11px] font-normal text-white/50">so far</span>}</td>
                    <td><input type="text" maxLength={500} aria-label={`Comment for ${s.fullName}`} value={r.comment} onChange={(e) => edit(s.id, 'comment', e.target.value)} className={`${INPUT} !min-w-44`} /></td>
                  </tr>
                );
              })}
            </Table>
            <div className="flex flex-wrap items-center gap-3">
              <Btn type="submit" kind="gold" icon={Save} busy={busy} disabled={!changed}>Save grades</Btn>
              <Badge tone={changed ? 'amber' : 'grey'}>{changed ? 'Not saved yet' : 'All changes saved'}</Badge>
              <span className="text-xs text-white/55">Leave a mark empty until the test has been taken.</span>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
