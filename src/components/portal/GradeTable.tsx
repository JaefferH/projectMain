import { SLOTS } from '@/lib/format';
import type { Grade } from '@/lib/types';
import { Badge, Table } from './ui';

export default function GradeTable({ grades }: { grades: Grade[] }) {
  return (
    <Table label="Grades" head={['Course', ...SLOTS.map((s) => ({ label: `${s.label} /${s.max}`, end: true })), { label: 'Total /100', end: true }, 'Result', 'Teacher comment']}>
      {grades.map((g) => (
        <tr key={g.courseId}>
          <td className="font-semibold text-white">{g.courseName}</td>
          {SLOTS.map((s) => <td key={s.key} className="text-end tabular-nums">{g.scores[s.key] ?? '–'}</td>)}
          <td className="text-end font-bold text-[#d4af37] tabular-nums">{g.total}</td>
          <td><Badge tone={!g.complete ? 'grey' : g.total >= 50 ? 'green' : 'red'}>{!g.complete ? 'In progress' : g.total >= 50 ? 'Pass' : 'Below 50'}</Badge></td>
          <td className="min-w-40">{g.comment || '–'}</td>
        </tr>
      ))}
    </Table>
  );
}
