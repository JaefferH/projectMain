import { useState } from 'react';
import { Edit2, Megaphone, Plus, Trash2 } from 'lucide-react';
import SlideModal, { FormField, SelectField, SubmitBtn, TextareaField } from '@/components/SlideModal';
import { Badge, Btn, Confirm, Empty, ErrorNote, IconBtn, PageHeader, useAction, usePages } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { AUDIENCES, today } from '@/lib/format';
import type { Announcement } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

const TYPES = { GENERAL: 'General', EVENT: 'Event', EXAM: 'Exam', MEETING: 'Meeting', HOLIDAY: 'Holiday', FEE_DUE: 'Fees', EMERGENCY: 'Urgent' };
const blank = { title: '', content: '', type: 'GENERAL', audience: 'ALL', classId: '', eventDate: '', expiresOn: '' };

export default function Announcements() {
  const { announcements, classes } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const { shown, pager } = usePages(announcements, 10);

  const open = (a: Announcement | 'new') => {
    clearError();
    setForm(a === 'new' ? blank : { title: a.title, content: a.content, type: a.type, audience: a.audience, classId: a.classId ?? '', eventDate: a.eventDate ?? '', expiresOn: a.expiresOn ?? '' });
    setEditing(a);
  };
  const field = (name: keyof typeof blank) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...form, eventDate: form.eventDate || null, expiresOn: form.expiresOn || null };
    if (await run(() => (editing === 'new' ? api.post('/portal/announcements', body) : api.put(`/portal/announcements/${(editing as Announcement).id}`, body)), 'Announcement published')) setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Megaphone} title="Announcements" sub="Shown on the dashboards of the people you choose">
        <Btn kind="gold" icon={Plus} onClick={() => open('new')}>New announcement</Btn>
      </PageHeader>
      {shown.length === 0 && <div className="glass-card"><Empty>Nothing announced yet.</Empty></div>}
      {shown.map((a) => (
        <article key={a.id} className="glass-card p-5">
          <div className="flex justify-between items-start gap-4">
            <div>
              <h2 className="font-bold text-white">{a.title}</h2>
              <p className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-white/60">
                <Badge tone="gold">{TYPES[a.type as keyof typeof TYPES] ?? 'General'}</Badge>
                <Badge tone="blue">{AUDIENCES[a.audience]}{a.classId && `, ${classes.find((c) => c.id === a.classId)?.name ?? 'one class'}`}</Badge>
                {a.expiresOn && a.expiresOn < today() && <Badge tone="grey">Expired</Badge>}
                Posted {a.date}{a.eventDate && `, event on ${a.eventDate}`}{a.expiresOn && `, until ${a.expiresOn}`}
              </p>
            </div>
            <div className="flex gap-1.5">
              <IconBtn label={`Edit ${a.title}`} icon={Edit2} onClick={() => open(a)} />
              <IconBtn label={`Delete ${a.title}`} icon={Trash2} danger onClick={() => setRemoving(a)} />
            </div>
          </div>
          <p className="mt-3 text-sm text-emerald-50/85 whitespace-pre-wrap break-words">{a.content}</p>
        </article>
      ))}
      {pager}
      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'New announcement' : 'Edit announcement'}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Title" required maxLength={160} {...field('title')} />
          <TextareaField label="Message" required rows={6} maxLength={4000} {...field('content')} />
          <SelectField label="Kind" {...field('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
          <SelectField label="Who sees it" {...field('audience')}>{Object.entries(AUDIENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
          <SelectField label="Only for one class" {...field('classId')}>
            <option value="">All classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <FormField label="Event date" type="date" {...field('eventDate')} />
          <FormField label="Hide after" type="date" {...field('expiresOn')} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label="Publish" busy={busy} />
        </form>
      </SlideModal>
      <Confirm open={Boolean(removing)} title="Delete announcement" action="Delete" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/announcements/${removing!.id}`)}>
        “{removing?.title}” will disappear from every dashboard.
      </Confirm>
    </div>
  );
}
