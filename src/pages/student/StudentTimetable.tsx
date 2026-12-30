import { Calendar } from 'lucide-react';
import CourseCards from '@/components/portal/CourseCards';
import { Empty, PageHeader } from '@/components/portal/ui';
import { useDataStore } from '@/store/useDataStore';

export default function StudentTimetable() {
  const { courses, term, students } = useDataStore();
  return (
    <div className="space-y-5">
      <PageHeader icon={Calendar} title="Class Schedule & Timetable" sub={[students[0]?.className, term?.name].filter(Boolean).join(', ')} />
      {courses.length ? <CourseCards courses={courses} showTeacher /> : <div className="glass-card"><Empty>Your class has no courses yet.</Empty></div>}
    </div>
  );
}
