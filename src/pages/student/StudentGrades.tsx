import { Award, FileText, GraduationCap } from 'lucide-react';
import GradeTable from '@/components/portal/GradeTable';
import StudentDossier from '@/components/StudentDossier';
import { Btn, Empty, PageHeader, Stats } from '@/components/portal/ui';
import { useDataStore } from '@/store/useDataStore';
import { useState } from 'react';

export default function StudentGrades() {
  const { grades, students, term } = useDataStore();
  const [history, setHistory] = useState(false);
  const done = grades.filter((g) => g.complete);
  return (
    <div className="space-y-5">
      <PageHeader icon={GraduationCap} title="My Grades & Assessment Report" sub={term ? `${term.name}, ${term.yearName}` : 'No active term'}>
        <Btn icon={FileText} onClick={() => setHistory(true)}>All terms</Btn>
      </PageHeader>
      {grades.length === 0 ? <div className="glass-card"><Empty>No grades yet this term.</Empty></div> : (
        <>
          <Stats
            items={[
              { label: 'Average of finished courses', value: done.length ? `${Math.round((done.reduce((a, g) => a + g.total, 0) / done.length) * 10) / 10} / 100` : '–', icon: Award, tone: 'gold' },
              { label: 'Finished courses', value: `${done.length} of ${grades.length}`, icon: GraduationCap, tone: 'green' },
            ]}
          />
          <GradeTable grades={grades} />
        </>
      )}
      <StudentDossier studentId={history ? (students[0]?.id ?? null) : null} onClose={() => setHistory(false)} />
    </div>
  );
}
