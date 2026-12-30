import { useCallback, useEffect, useState } from 'react';
import { BookCheck, Save } from 'lucide-react';
import StatusPicker from '@/components/portal/StatusPicker';
import { INPUT } from '@/components/SlideModal';
import { Avatar, Badge, Btn, Empty, ErrorNote, Loading, PageHeader, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { today } from '@/lib/format';
import type { Status } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

export default function TeacherAttendancePage() {
  const teachers = useDataStore((s) => s.teachers);
  const { busy, error, run, clearError } = useAction();
  const [date, setDate] = useState(today());
  const [marks, setMarks] = useState<Record<string, Status> | null>(null);
  const [saved, setSaved] = useState(false);
  const [readError, setReadError] = useState('');

  const read = useCallback(async () => {
    setMarks(null);
    setReadError('');
    clearError();
    try {
      const rows = await api.get<{ teacherId: string; status: Status }[]>(`/portal/staff-attendance?date=${date}`);
      setSaved(rows.length > 0);
      setMarks(Object.fromEntries(rows.map((r) => [r.teacherId, r.status])));
    } catch (e) {
      setReadError((e as Error).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  useEffect(() => void read(), [read]);

  const missing = teachers.filter((t) => !marks?.[t.id]).length;
  const save = async () => {
    const records = teachers.map((t) => ({ teacherId: t.id, status: marks![t.id] }));
    if (await run(() => api.put('/portal/staff-attendance', { date, records }), `Teacher attendance for ${date} saved`, false)) setSaved(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={BookCheck} title="Teacher Attendance Audit" sub="One record per teacher per day">
        <input type="date" aria-label="Date" required max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${INPUT} !w-auto`} />
      </PageHeader>
      <ErrorNote>{readError || error}</ErrorNote>
      <div className="glass-card p-4 sm:p-5 space-y-4">
        {!marks && !readError ? <Loading /> : teachers.length === 0 ? <Empty>No teachers added yet.</Empty> : marks && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Badge tone={saved ? 'green' : 'grey'}>{saved ? 'Saved for this day' : 'Not recorded yet'}</Badge>
              <Btn small onClick={() => setMarks(Object.fromEntries(teachers.map((t) => [t.id, marks[t.id] ?? 'Present'])))}>Mark the rest present</Btn>
            </div>
            <ul className="divide-y divide-white/10">
              {teachers.map((t) => (
                <li key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="flex items-center gap-3"><Avatar name={t.fullName} /><span><span className="block text-white font-medium">{t.fullName}</span><span className="text-xs text-white/55">{t.employeeNumber}</span></span></span>
                  <StatusPicker name={t.fullName} value={marks[t.id]} onChange={(v) => setMarks({ ...marks, [t.id]: v })} />
                </li>
              ))}
            </ul>
            <Btn kind="gold" icon={Save} busy={busy} disabled={missing > 0} onClick={save} className="w-full sm:w-auto">{missing ? `${missing} not marked yet` : 'Save attendance'}</Btn>
          </>
        )}
      </div>
    </div>
  );
}
