import { useCallback, useEffect, useState } from 'react';
import { BookCheck, Save } from 'lucide-react';
import StatusPicker from '@/components/portal/StatusPicker';
import { INPUT } from '@/components/SlideModal';
import { Avatar, Badge, Btn, Empty, ErrorNote, Filter, Loading, PageHeader, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { today } from '@/lib/format';
import type { Status } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

/** Used by teachers for their own courses, and by administrators for any course. */
export default function AttendanceSystem() {
  const { courses, students } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const [chosen, setCourseId] = useState('');
  const course = courses.find((c) => c.id === chosen) ?? courses[0];
  const courseId = course?.id;
  const [date, setDate] = useState(today());
  const [marks, setMarks] = useState<Record<string, Status> | null>(null);
  const [state, setState] = useState<'new' | 'saved' | 'changed'>('new');
  const [readError, setReadError] = useState('');

  const read = useCallback(async () => {
    if (!courseId) return;
    setMarks(null);
    setReadError('');
    clearError();
    try {
      const r = await api.get<{ saved: boolean; records: { studentId: string; status: Status }[] }>(`/portal/attendance?courseId=${courseId}&date=${date}`);
      setMarks(Object.fromEntries(r.records.map((x) => [x.studentId, x.status])));
      setState(r.saved ? 'saved' : 'new');
    } catch (e) {
      setReadError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, date]);
  useEffect(() => void read(), [read]);

  const list = students.filter((s) => s.classId === course?.classId);
  const missing = list.filter((s) => !marks?.[s.id]).length;
  const count = (status: Status) => list.filter((s) => marks?.[s.id] === status).length;
  const change = (next: Record<string, Status>) => {
    setMarks(next);
    setState('changed');
  };
  const save = async () => {
    const records = list.map((s) => ({ studentId: s.id, status: marks![s.id] }));
    if (await run(() => api.put('/portal/attendance', { courseId, date, records }), `Attendance for ${date} saved`)) setState('saved');
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={BookCheck} title="Student Attendance Register" sub={course ? `${course.name}, ${course.className}` : undefined}>
        {course && (
          <>
            <Filter label="Course" value={course.id} onChange={setCourseId} options={courses.map((c) => [c.id, `${c.name}, ${c.className}`])} />
            <input type="date" aria-label="Date" max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${INPUT} !w-auto`} />
          </>
        )}
      </PageHeader>
      <ErrorNote>{readError || error}</ErrorNote>
      <div className="glass-card p-4 sm:p-5 space-y-4">
        {!course ? <Empty>There are no courses this term yet.</Empty> : !marks && !readError ? <Loading /> : list.length === 0 ? <Empty>No students in {course.className} yet.</Empty> : marks && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Badge tone={state === 'saved' ? 'green' : state === 'changed' ? 'amber' : 'grey'}>{state === 'saved' ? 'Saved' : state === 'changed' ? 'Not saved yet' : 'Not recorded yet'}</Badge>
                <Badge tone="green">{count('Present')} present</Badge>
                <Badge tone="red">{count('Absent')} absent</Badge>
                <Badge tone="amber">{count('Permission')} with permission</Badge>
              </div>
              <Btn small onClick={() => change(Object.fromEntries(list.map((s) => [s.id, marks[s.id] ?? 'Present'])))}>Mark the rest present</Btn>
            </div>
            <ul className="divide-y divide-white/10">
              {list.map((s) => (
                <li key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-3"><Avatar name={s.fullName} /><span><span className="block text-white font-medium">{s.fullName}</span><span className="text-xs text-[#d4af37] font-mono">{s.registrationNumber}</span></span></span>
                  <StatusPicker name={s.fullName} value={marks[s.id]} onChange={(v) => change({ ...marks, [s.id]: v })} />
                </li>
              ))}
            </ul>
            <Btn kind="gold" icon={Save} busy={busy} disabled={missing > 0 || state === 'saved'} onClick={save} className="w-full sm:w-auto">
              {missing ? `${missing} not marked yet` : state === 'saved' ? 'Saved' : 'Save attendance'}
            </Btn>
          </>
        )}
      </div>
    </div>
  );
}
