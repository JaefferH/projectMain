import { useState } from 'react';
import { Calendar } from 'lucide-react';
import CourseCards from '@/components/portal/CourseCards';
import SlideModal, { FormField, SubmitBtn } from '@/components/SlideModal';
import { Empty, ErrorNote, PageHeader, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import type { Course } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

export default function MySchedule() {
  const courses = useDataStore((s) => s.courses);
  const { busy, error, run, clearError } = useAction();
  const [editing, setEditing] = useState<Course | null>(null);
  const [schedule, setSchedule] = useState('');
  const [room, setRoom] = useState('');

  const open = (c: Course) => {
    clearError();
    setSchedule(c.schedule ?? '');
    setRoom(c.room ?? '');
    setEditing(c);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => api.patch(`/portal/courses/${editing!.id}/schedule`, { schedule, room }), 'Schedule updated')) setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Calendar} title="Teaching Schedule & Timetable" sub="Changes show at once to your students and the office" />
      {courses.length ? <CourseCards courses={courses} onEdit={open} /> : <div className="glass-card"><Empty>No courses are assigned to you this term.</Empty></div>}
      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={`${editing?.name ?? ''}, ${editing?.className ?? ''}`}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Schedule" required maxLength={120} placeholder="e.g. Mon and Wed, 4:00 PM" value={schedule} onChange={(e) => setSchedule(e.target.value)} />
          <FormField label="Room" required maxLength={60} value={room} onChange={(e) => setRoom(e.target.value)} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label="Save schedule" busy={busy} />
        </form>
      </SlideModal>
    </div>
  );
}
