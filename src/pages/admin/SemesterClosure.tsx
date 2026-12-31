import { useState } from 'react';
import { Archive, ArrowUpCircle, CheckCircle, FileArchive } from 'lucide-react';
import { FormField, SelectField } from '@/components/SlideModal';
import MoveClassesUp from '@/components/portal/MoveClassesUp';
import { Btn, Empty, ErrorNote, PageHeader, Panel, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { birr } from '@/lib/format';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

export default function SemesterClosure() {
  const { term, years, students, courses } = useDataStore();
  const setScreen = useAppStore((s) => s.setScreen);
  const { busy, error, run } = useAction();
  const [nextId, setNextId] = useState('');
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<{ closed: string; students: number; courses: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const newYear = students.some((s) => s.lastYearClassName && s.lastYearClassName === s.className);

  const options = years.flatMap((y) => y.terms.filter((t) => !t.closedAt && t.id !== term?.id).map((t) => ({ id: t.id, label: `${t.name}, ${y.name}` })));
  const owed = students.reduce((a, s) => a + Math.max(0, s.fees?.balance ?? 0), 0);

  const close = async (e: React.FormEvent) => {
    e.preventDefault();
    const done = await run(() => api.post<NonNullable<typeof result>>(`/portal/terms/${term!.id}/close`, { nextTermId: nextId || null }));
    if (done) {
      setResult(done);
      setTyped('');
      setNextId('');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <PageHeader icon={FileArchive} title="Academic Term Closure" sub="Finish a term and carry the school into the next one" />
      {result && (
        <Panel>
          <p role="status" className="flex items-start gap-3 text-emerald-100"><CheckCircle className="text-emerald-400 shrink-0" /> {result.closed} is closed. {result.students} student(s) and {result.courses} course(s) were carried into the next term. Every old record can still be read under Closed Terms.</p>
          <div className="flex flex-wrap gap-2 mt-4">
            {newYear && <Btn kind="gold" small icon={ArrowUpCircle} onClick={() => setMoving(true)}>Move classes up</Btn>}
            <Btn small icon={Archive} onClick={() => setScreen('admin_closed_terms')}>Open Closed Terms</Btn>
          </div>
        </Panel>
      )}
      {!term ? (
        <div className="glass-card"><Empty action={<Btn kind="gold" onClick={() => setScreen('admin_academics')}>Open Academic Setup</Btn>}>There is no active term to close.</Empty></div>
      ) : (
        <Panel title={`Close ${term.name}, ${term.yearName}`}>
          <form onSubmit={close} className="space-y-5 text-sm text-emerald-50/85">
            <ul className="list-disc ps-5 space-y-1.5">
              <li>{students.length} students and {courses.length} courses are in this term, with {birr(owed)} in fees still owed. Unpaid fees stay on each student's balance.</li>
              <li>Grades and attendance are kept for good, but nobody can change them afterwards.</li>
              <li>With a next term chosen, classes, courses, teachers, students and the same fees carry over. In a new year, classes keep their names. Press “Move classes up” afterwards.</li>
              <li>This can't be undone.</li>
            </ul>
            <SelectField label="Continue in" value={nextId} onChange={(e) => setNextId(e.target.value)} hint={options.length ? undefined : 'To carry over, first add the next term in Academic Setup.'}>
              <option value="">Don't carry over, just close</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </SelectField>
            <FormField label={`Type "${term.name}" to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            <ErrorNote>{error}</ErrorNote>
            <Btn type="submit" kind="danger" icon={FileArchive} busy={busy} disabled={typed.trim() !== term.name}>Close {term.name}</Btn>
          </form>
        </Panel>
      )}
      <MoveClassesUp open={moving} onClose={() => setMoving(false)} />
    </div>
  );
}
