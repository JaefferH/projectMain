import { useState } from 'react';
import { Download, Eye, Users } from 'lucide-react';
import StudentDossier from '@/components/StudentDossier';
import { Avatar, Badge, Btn, Empty, Filter, IconBtn, PageHeader, SearchBox, Table, usePages } from '@/components/portal/ui';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { matches } from '@/lib/format';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

export default function StudentRoster() {
  const { students, courses } = useDataStore();
  const me = useAppStore((s) => s.user);
  const [search, setSearch] = useState('');
  const [className, setClassName] = useState('');
  const [viewing, setViewing] = useState<string | null>(null);
  const list = students.filter((s) => matches(search, s.fullName, s.registrationNumber, s.fathersName, s.guardian?.name, s.guardian?.phone)).filter((s) => !className || s.className === className);
  const { shown, pager, setPage } = usePages(list);
  const classNames = [...new Set(students.map((s) => s.className ?? ''))].filter(Boolean).sort();

  return (
    <div className="space-y-5">
      <PageHeader icon={Users} title="My Students & Guardians" sub="Students in your courses, your homeroom class, or assigned to you by the office">
        <Btn icon={Download} disabled={!list.length} onClick={() => exportWorkbook('My_students', { Students: list.map((s) => ({ ID: s.registrationNumber, Name: s.fullName, Class: s.className, Guardian: s.guardian?.name, Phone: s.guardian?.phone })) })}>Export</Btn>
      </PageHeader>
      <div className="glass-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-3">
          <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, student ID or guardian" />
          <Filter label="Class" value={className} onChange={(v) => { setClassName(v); setPage(1); }} options={[['', 'All my classes'], ...classNames.map((c): [string, string] => [c, c])]} />
        </div>
        {shown.length === 0 ? <Empty>{students.length ? 'No student matches.' : 'No students are assigned to you yet. The office assigns students and courses.'}</Empty> : (
          <Table label="My students" head={['Student', 'Class', 'Courses with me', 'Guardian', { label: '', end: true }]}>
            {shown.map((s) => (
              <tr key={s.id}>
                <td><span className="flex items-center gap-3"><Avatar name={s.fullName} /><span><span className="block text-white font-semibold">{s.fullName}</span><span className="text-xs text-[#d4af37] font-mono">{s.registrationNumber}</span></span></span></td>
                <td className="whitespace-nowrap">{s.className}</td>
                <td>
                  {courses.filter((c) => c.classId === s.classId).map((c) => c.name).join(', ')}
                  {s.leadTeacherId === me?.id && <span className="block mt-1"><Badge tone="gold">Your personal student</Badge></span>}
                </td>
                <td>{s.guardian?.name}<span className="block text-xs">{s.guardian?.phone ? <a className="text-emerald-300 hover:underline" href={`tel:${s.guardian.phone}`}>{s.guardian.phone}</a> : 'No phone'}</span></td>
                <td className="text-end"><IconBtn label={`View ${s.fullName}`} icon={Eye} onClick={() => setViewing(s.id)} /></td>
              </tr>
            ))}
          </Table>
        )}
        {pager}
      </div>
      <StudentDossier studentId={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
