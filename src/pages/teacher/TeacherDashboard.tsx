import { BookCheck, BookOpen, GraduationCap, UserCheck, Users } from 'lucide-react';
import { IslamicQuoteBanner } from '@/components/ArabicDecoration';
import CourseCards from '@/components/portal/CourseCards';
import Notices from '@/components/portal/Notices';
import ProfileCard from '@/components/portal/ProfileCard';
import { Btn, Empty, Panel, Stats } from '@/components/portal/ui';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

export default function TeacherDashboard() {
  const { teachers, courses, students, term } = useDataStore();
  const setScreen = useAppStore((s) => s.setScreen);
  const me = teachers[0];
  if (!me) return null;
  return (
    <div className="space-y-5">
      <IslamicQuoteBanner quote="“طَلَبُ الْعِلْمِ فَرِيضَةٌ عَلَى كُلِّ مُسْلِمٍ”" translation="“Seeking knowledge is a duty upon every Muslim.” — Prophet Muhammad (PBUH)" />
      <ProfileCard name={me.fullName} title={`Welcome, ${me.fullName}`}>
        <span>Employee No. <span className="font-mono text-[#d4af37]">{me.employeeNumber}</span></span>
        <span>{me.phone ?? 'No phone on record'}</span>
        <span>{term ? `${term.name}, ${term.yearName}` : 'No active term'}</span>
      </ProfileCard>
      <Stats
        items={[
          { label: 'My students', value: students.length, icon: Users, tone: 'blue' },
          { label: 'My courses', value: courses.length, icon: BookOpen, tone: 'gold' },
          { label: 'Personal students', value: students.filter((s) => s.leadTeacherId === me.id).length, sub: 'Assigned to you by the office', icon: UserCheck, tone: 'green' },
        ]}
      />
      <div className="flex flex-wrap gap-3">
        <Btn kind="gold" icon={BookCheck} onClick={() => setScreen('teacher_attendance')}>Take attendance</Btn>
        <Btn icon={GraduationCap} onClick={() => setScreen('teacher_gradebook')}>Enter grades</Btn>
      </div>
      <Panel title="My courses" icon={BookOpen}>{courses.length ? <CourseCards courses={courses} /> : <Empty>No courses are assigned to you this term.</Empty>}</Panel>
      <Notices />
    </div>
  );
}
