import { useState } from 'react';
import { BookCheck, CheckCircle, Clock, XCircle } from 'lucide-react';
import { Empty, Filter, PageHeader, Stats, StatusBadge, Table, usePages } from '@/components/portal/ui';
import { useDataStore } from '@/store/useDataStore';

export default function StudentAttendance() {
  const { attendance, term } = useDataStore();
  const [scope, setScope] = useState('term');
  const [course, setCourse] = useState('');
  const inScope = attendance.filter((a) => scope === 'all' || a.termId === term?.id);
  const list = inScope.filter((a) => !course || a.courseName === course);
  const count = (s: string) => list.filter((a) => a.status === s).length;
  const { shown, pager, setPage } = usePages(list, 15);
  return (
    <div className="space-y-5">
      <PageHeader icon={BookCheck} title="My Attendance Register">
        <Filter label="Period" value={scope} onChange={(v) => { setScope(v); setPage(1); }} options={[['term', 'This term'], ['all', 'All terms']]} />
        <Filter label="Course" value={course} onChange={(v) => { setCourse(v); setPage(1); }} options={[['', 'All courses'], ...[...new Set(inScope.map((a) => a.courseName))].map((c): [string, string] => [c, c])]} />
      </PageHeader>
      <Stats
        items={[
          { label: 'Attendance rate', value: list.length ? `${Math.round((count('Present') / list.length) * 100)}%` : '–', icon: BookCheck, tone: 'gold' },
          { label: 'Present', value: count('Present'), icon: CheckCircle, tone: 'green' },
          { label: 'Absent', value: count('Absent'), icon: XCircle, tone: 'red' },
          { label: 'With permission', value: count('Permission'), icon: Clock, tone: 'amber' },
        ]}
      />
      <div className="glass-card p-4 sm:p-5">
        {shown.length === 0 ? <Empty>No attendance recorded.</Empty> : (
          <Table label="Attendance" head={['Date', 'Course', 'Status']}>
            {shown.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{a.date}</td><td className="text-white font-medium">{a.courseName}</td><td><StatusBadge status={a.status} /></td></tr>)}
          </Table>
        )}
        {pager}
      </div>
    </div>
  );
}
