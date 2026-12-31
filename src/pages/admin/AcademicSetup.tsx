import { useState } from 'react';
import { ArrowUpCircle, CalendarRange, Edit2, Plus, School, Trash2 } from 'lucide-react';
import MoveClassesUp from '@/components/portal/MoveClassesUp';
import SlideModal, { FormField, SelectField, SubmitBtn } from '@/components/SlideModal';
import { Badge, Btn, Confirm, Empty, ErrorNote, IconBtn, PageHeader, Panel, Table, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { TERM_TYPES } from '@/lib/format';
import type { SchoolClass, Term, Year } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

type Editing =
  | { kind: 'year'; item?: Year }
  | { kind: 'term'; year: Year; item?: Term }
  | { kind: 'class'; item?: SchoolClass };

const EMPTY = { name: '', type: 'SEMESTER_1', startDate: '', endDate: '', grade: '', section: '', capacity: '', homeroomTeacherId: '' };

export default function AcademicSetup() {
  const { years, classes, teachers, term } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const activate = useAction();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [moving, setMoving] = useState(false);
  const [removing, setRemoving] = useState<SchoolClass | null>(null);

  const open = (next: Editing) => {
    clearError();
    if (next.kind === 'class') {
      const c = next.item;
      setForm({ ...EMPTY, grade: c?.grade ?? '', section: c?.section ?? '', capacity: c?.capacity ? String(c.capacity) : '', homeroomTeacherId: c?.homeroomTeacherId ?? '' });
    } else {
      const { item } = next;
      const used = next.kind === 'term' ? next.year.terms.map((t) => t.type) : [];
      const free = Object.keys(TERM_TYPES).find((type) => !used.some((u) => u === type)) ?? 'SEMESTER_1';
      setForm({ ...EMPTY, name: item?.name ?? '', startDate: item?.startDate ?? '', endDate: item?.endDate ?? '', type: next.kind === 'term' ? (next.item?.type ?? free) : '' });
    }
    setEditing(next);
  };
  const field = (name: keyof typeof EMPTY) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { name, startDate, endDate, type, grade, section, homeroomTeacherId } = form;
    const [path, body] =
      editing.kind === 'year' ? ['/portal/years', { name, startDate, endDate }]
      : editing.kind === 'term' ? ['/portal/terms', { yearId: editing.year.id, name, type, startDate, endDate }]
      : ['/portal/classes', { grade, section, capacity: form.capacity ? Number(form.capacity) : null, homeroomTeacherId }];
    if (await run(() => (editing.item ? api.put(`${path}/${editing.item.id}`, body) : api.post(path as string, body)), 'Saved')) setEditing(null);
  };

  const noun = editing?.kind === 'year' ? 'academic year' : editing?.kind;

  return (
    <div className="space-y-5">
      <PageHeader icon={CalendarRange} title="Academic Setup" sub="Years, terms, and the classes students join" >
        <Btn icon={Plus} kind={years.length ? 'plain' : 'gold'} onClick={() => open({ kind: 'year' })}>Add year</Btn>
        <Btn icon={Plus} kind="gold" disabled={!term} onClick={() => open({ kind: 'class' })}>Add class</Btn>
      </PageHeader>
      {!term && (
        <div className="glass-card">
          <Empty>{years.length ? 'No term is active. Add a term to a year below, or activate one.' : 'Start here: add the academic year, then its first term, then your classes.'}</Empty>
        </div>
      )}
      <ErrorNote>{activate.error}</ErrorNote>

      {years.map((y) => (
        <Panel
          key={y.id} title={y.name} icon={CalendarRange}
          action={
            <span className="flex gap-2">
              <Btn small icon={Edit2} onClick={() => open({ kind: 'year', item: y })}>Edit year</Btn>
              <Btn small icon={Plus} onClick={() => open({ kind: 'term', year: y })}>Add term</Btn>
            </span>
          }
        >
          <p className="text-sm text-white/60 mb-3">{y.startDate} to {y.endDate}</p>
          {y.terms.length === 0 ? (
            <Empty>No terms in this year yet.</Empty>
          ) : (
            <Table label={`Terms in ${y.name}`} head={['Term', 'Dates', 'Status', { label: '', end: true }]}>
              {y.terms.map((t) => (
                <tr key={t.id}>
                  <td className="font-semibold text-white">{t.name}</td>
                  <td className="whitespace-nowrap">{t.startDate} to {t.endDate}</td>
                  <td>{t.closedAt ? <Badge tone="blue">Closed</Badge> : t.isCurrent ? <Badge tone="green">Current term</Badge> : <Badge tone="grey">Not active</Badge>}</td>
                  <td>
                    {!t.closedAt && (
                      <div className="flex justify-end gap-1.5">
                        {!t.isCurrent && !term && <Btn small busy={activate.busy} onClick={() => activate.run(() => api.post(`/portal/terms/${t.id}/activate`), `${t.name} is now the current term`)}>Activate</Btn>}
                        <IconBtn label={`Edit ${t.name}`} icon={Edit2} onClick={() => open({ kind: 'term', year: y, item: t })} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      ))}

      {term && (
        <Panel
          title={`Classes and sections, ${term.yearName}`} icon={School}
          action={classes.length > 1 && <Btn small icon={ArrowUpCircle} onClick={() => setMoving(true)}>Move classes up</Btn>}
        >
          {classes.length === 0 ? (
            <Empty>No classes yet. Add one so students can be registered.</Empty>
          ) : (
            <Table label="Classes" head={['Class', 'Homeroom teacher', { label: 'Students', end: true }, { label: 'Courses', end: true }, { label: '', end: true }]}>
              {classes.map((c) => (
                <tr key={c.id}>
                  <td><span className="font-semibold text-white">{c.name}</span></td>
                  <td>{c.homeroomTeacherName ?? <span className="text-white/50">Not assigned</span>}</td>
                  <td className="text-end">{c.studentCount}{c.capacity ? ` of ${c.capacity}` : ''}</td>
                  <td className="text-end">{c.courseCount}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      <IconBtn label={`Edit ${c.name}`} icon={Edit2} onClick={() => open({ kind: 'class', item: c })} />
                      <IconBtn label={`Delete ${c.name}`} icon={Trash2} danger onClick={() => setRemoving(c)} />
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      )}

      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={`${editing?.item ? 'Edit' : 'Add'} ${noun ?? ''}`}>
        <form onSubmit={save} className="space-y-4">
          {editing?.kind === 'class' ? (
            <>
              <FormField label="Grade or level" required maxLength={60} placeholder="e.g. Grade 3 or Hifz" {...field('grade')} />
              <FormField label="Section" maxLength={30} placeholder="e.g. A" {...field('section')} />
              <FormField label="Capacity" type="number" min="1" max="1000" hint="Leave empty for no limit." {...field('capacity')} />
              <SelectField label="Homeroom teacher" {...field('homeroomTeacherId')} hint="Sees every student in the class.">
                <option value="">Not assigned</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
              </SelectField>
            </>
          ) : (
            <>
              <FormField label="Name" required maxLength={60} placeholder={editing?.kind === 'year' ? 'e.g. 2026/2027' : 'e.g. Semester 1'} {...field('name')} />
              {editing?.kind === 'term' && (
                <SelectField label="Type" {...field('type')}>{Object.entries(TERM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
              )}
              <FormField label="Starts" type="date" required {...field('startDate')} />
              <FormField label="Ends" type="date" required min={form.startDate} {...field('endDate')} />
            </>
          )}
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label="Save" busy={busy} />
        </form>
      </SlideModal>
      <MoveClassesUp open={moving} onClose={() => setMoving(false)} />
      <Confirm open={Boolean(removing)} title="Delete class" action="Delete class" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/classes/${removing!.id}`)}>
        {removing?.name} will be deleted. This works only while it has no students, courses or records.
      </Confirm>
    </div>
  );
}
