import { useState } from 'react';
import { BookOpen, Clock, Edit2, MapPin, Plus, Trash2, User, Users } from 'lucide-react';
import SlideModal, { FormField, SelectField, SubmitBtn, TextareaField } from '@/components/SlideModal';
import { Btn, Confirm, Empty, ErrorNote, Filter, IconBtn, PageHeader, SearchBox, useAction, usePages } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { matches } from '@/lib/format';
import type { Course } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

const blank = { name: '', code: '', description: '', classId: '', teacherId: '', schedule: '', room: '' };

export default function CourseManagement() {
  const { courses, classes, teachers, term } = useDataStore();
  const setScreen = useAppStore((s) => s.setScreen);
  const { busy, error, run, clearError } = useAction();
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [editing, setEditing] = useState<Course | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [removing, setRemoving] = useState<Course | null>(null);

  const list = courses
    .filter((c) => matches(search, c.name, c.code, c.className, c.teacherName, c.room))
    .filter((c) => !classId || c.classId === classId)
    .filter((c) => !teacherId || (teacherId === 'none' ? !c.teacherId : c.teacherId === teacherId));
  const { shown, pager, setPage } = usePages(list);

  const open = (c: Course | 'new') => {
    clearError();
    setForm(c === 'new' ? { ...blank, classId } : { name: c.name, code: c.code, description: c.description ?? '', classId: c.classId, teacherId: c.teacherId ?? '', schedule: c.schedule ?? '', room: c.room ?? '' });
    setEditing(c);
  };
  const field = (name: keyof typeof blank) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => (editing === 'new' ? api.post('/portal/courses', form) : api.put(`/portal/courses/${editing!.id}`, form)), 'Course saved');
    if (ok) setEditing(null);
  };
  const ready = Boolean(term && classes.length);

  return (
    <div className="space-y-5">
      <PageHeader icon={BookOpen} title="Academic Courses & Classes" sub="A course is one subject taught to one class by one teacher">
        <Btn onClick={() => setScreen('admin_academics')}>Classes and terms</Btn>
        <Btn kind="gold" icon={Plus} disabled={!ready} onClick={() => open('new')}>Add course</Btn>
      </PageHeader>

      <div className="flex flex-wrap gap-3">
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search course, class, teacher or room" />
        <Filter label="Class" value={classId} onChange={(v) => { setClassId(v); setPage(1); }} options={[['', 'All classes'], ...classes.map((c): [string, string] => [c.id, c.name])]} />
        <Filter label="Teacher" value={teacherId} onChange={(v) => { setTeacherId(v); setPage(1); }} options={[['', 'All teachers'], ['none', 'Without a teacher'], ...teachers.map((t): [string, string] => [t.id, t.fullName])]} />
      </div>

      {shown.length === 0 && (
        <div className="glass-card">
          <Empty action={!ready && <Btn kind="gold" onClick={() => setScreen('admin_academics')}>Open Academic Setup</Btn>}>
            {!ready ? 'Create a term and a class first.' : courses.length ? 'No course matches these filters.' : 'No courses this term yet.'}
          </Empty>
        </div>
      )}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {shown.map((c) => (
          <article key={c.id} className="glass-card p-5 flex flex-col gap-3">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="font-bold text-white">{c.name}</h2>
                <p className="text-xs text-[#d4af37]">{c.className} · <span className="font-mono">{c.code}</span></p>
              </div>
              <div className="flex gap-1.5">
                <IconBtn label={`Edit ${c.name}, ${c.className}`} icon={Edit2} onClick={() => open(c)} />
                <IconBtn label={`Delete ${c.name}, ${c.className}`} icon={Trash2} danger onClick={() => setRemoving(c)} />
              </div>
            </div>
            <ul className="space-y-1.5 text-sm text-emerald-50/85">
              <li className="flex items-center gap-2"><User size={14} className="text-[#d4af37]" />{c.teacherName ?? <span className="text-amber-300">No teacher assigned</span>}</li>
              <li className="flex items-center gap-2"><Clock size={14} className="text-[#d4af37]" />{c.schedule ?? 'Time not set'}</li>
              <li className="flex items-center gap-2"><MapPin size={14} className="text-[#d4af37]" />{c.room ?? 'Room not set'}</li>
              <li className="flex items-center gap-2"><Users size={14} className="text-[#d4af37]" />{c.studentCount} student(s)</li>
            </ul>
          </article>
        ))}
      </div>
      {pager}

      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add course' : 'Edit course'}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Subject" required maxLength={120} placeholder="e.g. Tajweed" list="subjects" {...field('name')} />
          <datalist id="subjects">{[...new Set(courses.map((c) => c.name))].map((n) => <option key={n} value={n} />)}</datalist>
          {editing === 'new' && <FormField label="Code" maxLength={30} hint="Leave empty to generate one." {...field('code')} />}
          <SelectField label="Class" required {...field('classId')}>
            <option value="">Choose a class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <SelectField label="Teacher" {...field('teacherId')} hint="Changing the teacher moves the students, grades and attendance to the new teacher at once.">
            <option value="">Not assigned yet</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
          </SelectField>
          <FormField label="Schedule" maxLength={120} placeholder="e.g. Mon and Wed, 4:00 PM" {...field('schedule')} />
          <FormField label="Room" maxLength={60} {...field('room')} />
          <TextareaField label="Description" rows={3} maxLength={500} {...field('description')} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label="Save course" busy={busy} />
        </form>
      </SlideModal>
      <Confirm open={Boolean(removing)} title="Delete course" action="Delete course" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/courses/${removing!.id}`)}>
        {removing?.name} for {removing?.className} will be deleted. This works only while it has no grades or attendance.
      </Confirm>
    </div>
  );
}
