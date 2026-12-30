import { BookOpen, GraduationCap, UserCheck, Wallet } from 'lucide-react';
import { IslamicQuoteBanner } from '@/components/ArabicDecoration';
import CourseCards from '@/components/portal/CourseCards';
import Notices from '@/components/portal/Notices';
import ProfileCard from '@/components/portal/ProfileCard';
import { Empty, Panel, Stats } from '@/components/portal/ui';
import { birr } from '@/lib/format';
import { useDataStore } from '@/store/useDataStore';

export default function StudentDashboard() {
  const { students, courses, attendance, term } = useDataStore();
  const me = students[0];
  if (!me) return null;
  const now = attendance.filter((a) => a.termId === term?.id);
  const present = now.filter((a) => a.status === 'Present').length;
  const balance = me.fees?.balance ?? 0;
  return (
    <div className="space-y-5">
      <IslamicQuoteBanner quote="“رَبِّ زِدْنِي عِلْمًا وَفَهْمًا”" translation="“My Lord, increase me in knowledge and true understanding.”" />
      <ProfileCard name={me.fullName} title={`Welcome, ${me.fullName}`}>
        <span>Student ID <span className="font-mono text-[#d4af37]">{me.registrationNumber}</span></span>
        <span>Class: <strong className="text-white">{me.className ?? 'not enrolled this term'}</strong></span>
        <span>Teacher: <strong className="text-white">{me.leadTeacherName ?? 'not assigned yet'}</strong></span>
      </ProfileCard>
      <Stats
        items={[
          { label: 'My courses', value: courses.length, sub: term?.name, icon: BookOpen, tone: 'gold' },
          { label: 'Attendance this term', value: now.length ? `${Math.round((present / now.length) * 100)}%` : '–', sub: now.length ? `${present} of ${now.length} present` : 'Nothing recorded yet', icon: GraduationCap, tone: 'green' },
          { label: 'Fee balance', value: balance > 0 ? birr(balance) : 'Nothing due', sub: me.fees ? `${birr(me.fees.amountPaid)} paid this term` : undefined, icon: Wallet, tone: balance > 0 ? 'amber' : 'green' },
        ]}
      />
      <Panel title="My courses" icon={BookOpen}>{courses.length ? <CourseCards courses={courses} showTeacher /> : <Empty>Your class has no courses yet.</Empty>}</Panel>
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Notices />
        <Panel title="My guardian" icon={UserCheck}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[['Name', me.guardian?.name], ['Relationship', me.guardian?.relationship], ['Phone', me.guardian?.phone], ['Address', me.address]].map(([k, v]) => (
              <div key={k}><dt className="text-white/55 text-xs">{k}</dt><dd className="text-white break-words">{v ?? 'Not recorded'}</dd></div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-white/55">If something is wrong, ask the school office to correct it.</p>
        </Panel>
      </div>
    </div>
  );
}
