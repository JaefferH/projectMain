import { useState } from 'react';
import { ArrowUpCircle, CheckCircle } from 'lucide-react';
import SlideModal, { SelectField } from '@/components/SlideModal';
import { Btn, Empty, ErrorNote, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import type { SchoolClass, Student } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

const people = (n: number) => `${n} student${n === 1 ? '' : 's'}`;

/** Grade 1 - A suggests Grade 2 - A, or the only Grade 2 there is. */
function nextClass(from: SchoolClass, classes: SchoolClass[]) {
  const grade = from.grade.trim().toLowerCase();
  const next = grade.replace(/\d+/, (n) => String(Number(n) + 1));
  if (next === grade) return undefined;
  const found = classes.filter((c) => c.grade.trim().toLowerCase() === next);
  return found.find((c) => c.section?.toLowerCase() === from.section?.toLowerCase()) ?? (found.length === 1 ? found[0] : undefined);
}

function Planner({ onClose }: { onClose: () => void }) {
  const { term, classes, students } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const [opened, setOpened] = useState('');
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState<{ students: number; classes: number } | null>(null);

  // In a new year, only students still in last year's class are waiting to move. This stops anyone moving up twice.
  const newYear = students.some((s) => s.lastYearClassName);
  const waiting = (s: Student) => !newYear || s.lastYearClassName === s.className;
  const [to, setTo] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      classes.map((c) => {
        const alreadyMoved = students.some((s) => s.lastYearClassName === c.name && s.className !== c.name);
        return [c.id, newYear && !alreadyMoved ? (nextClass(c, classes)?.id ?? '') : ''];
      }),
    ),
  );
  const [picked, setPicked] = useState(() => new Set(students.filter(waiting).map((s) => s.id)));

  const rows = classes.map((c) => {
    const list = students.filter((s) => s.classId === c.id);
    return { cls: c, list, target: classes.find((x) => x.id === to[c.id]), going: list.filter((s) => picked.has(s.id)) };
  });
  const moves = rows.filter((r) => r.target && r.going.length);
  const total = moves.reduce((a, m) => a + m.going.length, 0);
  const after = rows
    .map(({ cls, list }) => {
      const joining = moves.filter((m) => m.target!.id === cls.id).reduce((a, m) => a + m.going.length, 0);
      const staying = list.length - (moves.find((m) => m.cls.id === cls.id)?.going.length ?? 0);
      return { cls, joining, staying, full: joining > 0 && cls.capacity !== null && joining + staying > cls.capacity };
    })
    .filter((a) => a.joining > 0);

  const toggle = (ids: string[], on: boolean) =>
    setPicked((old) => {
      const next = new Set(old);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  const move = async () => {
    const body = { termId: term!.id, moves: moves.map((m) => ({ fromClassId: m.cls.id, toClassId: m.target!.id, studentIds: m.going.map((s) => s.id) })) };
    const result = await run(() => api.post<{ students: number; classes: number }>('/portal/classes/move-up', body));
    if (result) setDone(result);
  };

  if (done) {
    return (
      <div className="space-y-5 text-sm">
        <p role="status" className="flex items-start gap-3 text-emerald-100"><CheckCircle className="text-emerald-400 shrink-0" /> {people(done.students)} moved to their new class. Nobody needs to register again.</p>
        <Btn kind="gold" className="w-full" onClick={onClose}>Done</Btn>
      </div>
    );
  }
  if (!students.some((s) => s.classId)) return <Empty>No students are in a class yet.</Empty>;

  if (checking) {
    return (
      <div className="space-y-5 text-sm text-emerald-50/85">
        <ul aria-label="Moves" className="space-y-2">
          {moves.map((m) => (
            <li key={m.cls.id} className="glass-card px-4 py-3"><strong className="text-white">{m.cls.name}</strong> to <strong className="text-white">{m.target!.name}</strong>: {people(m.going.length)}</li>
          ))}
        </ul>
        <div>
          <h3 className="text-[#d4af37] font-semibold mb-2">After the move</h3>
          <ul className="space-y-1.5">
            {after.map((a) => (
              <li key={a.cls.id}>
                {a.cls.name}: {people(a.joining + a.staying)}
                {a.staying > 0 && <span className="text-amber-300"> ({a.staying} stay and {a.joining} join)</span>}
                {a.full && <span className="text-red-300"> It has room for only {a.cls.capacity}.</span>}
              </li>
            ))}
          </ul>
        </div>
        <p>Names, sign-ins, fees, personal teachers and old records stay the same. Each student gets the courses of the new class.</p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex gap-3">
          <Btn className="flex-1" disabled={busy} onClick={() => { clearError(); setChecking(false); }}>Back</Btn>
          <Btn kind="gold" className="flex-1" busy={busy} disabled={after.some((a) => a.full)} onClick={move}>Move {people(total)}</Btn>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm text-emerald-50/85">
      {newYear
        ? <p>Choose where each class goes in {term?.yearName}. Untick a student who repeats the year.</p>
        : <p className="text-amber-200">The new school year hasn't started. First close last year's term in Term Closure and continue in the new year, then come back here.</p>}
      {rows.filter((r) => r.list.length).map(({ cls, list, target, going }) => (
        <section key={cls.id} aria-label={cls.name} className="glass-card p-4 space-y-3">
          <SelectField label={`${cls.name} (${people(list.length)}) moves to`} value={to[cls.id] ?? ''} onChange={(e) => setTo((old) => ({ ...old, [cls.id]: e.target.value }))}>
            <option value="">Stays in {cls.name}</option>
            {classes.filter((c) => c.id !== cls.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          {target && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{going.length} of {list.length} will move</span>
              <Btn small aria-expanded={opened === cls.id} onClick={() => setOpened(opened === cls.id ? '' : cls.id)}>{opened === cls.id ? 'Hide students' : 'Choose students'}</Btn>
            </div>
          )}
          {target && opened === cls.id && (
            <div className="border-t border-white/10 pt-3">
              <Btn small className="mb-2" onClick={() => toggle(list.map((s) => s.id), going.length < list.length)}>{going.length < list.length ? 'Tick all' : 'Untick all'}</Btn>
              <ul className="max-h-72 overflow-y-auto">
                {list.map((s) => (
                  <li key={s.id}>
                    <label className="flex items-center gap-3 py-2 cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 shrink-0 accent-[#d4af37]" checked={picked.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                      <span className="min-w-0">
                        <span className="text-white break-words">{s.fullName}</span>
                        <span className="block text-xs text-white/60">{s.registrationNumber}{!waiting(s) && (s.lastYearClassName ? `, was in ${s.lastYearClassName} last year` : ', new this year')}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
      <Btn kind="gold" icon={ArrowUpCircle} className="w-full" disabled={!total} onClick={() => setChecking(true)}>{total ? `Check the move of ${people(total)}` : 'Choose a class to move'}</Btn>
    </div>
  );
}

/** Moves whole classes to their next class in one step, after a new school year has started. */
export default function MoveClassesUp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <SlideModal open={open} onClose={onClose} title="Move classes up">
      <Planner onClose={onClose} />
    </SlideModal>
  );
}
