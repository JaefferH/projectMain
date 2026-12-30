import { Clock, Edit2, MapPin, User, Users } from 'lucide-react';
import type { Course } from '@/lib/types';
import { Btn } from './ui';

export default function CourseCards({ courses, showTeacher, onEdit }: { courses: Course[]; showTeacher?: boolean; onEdit?: (c: Course) => void }) {
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {courses.map((c) => (
        <article key={c.id} className="glass-card p-5 border-s-4 !border-s-[#d4af37]/70 space-y-3">
          <div className="flex justify-between items-start gap-3">
            <div><h3 className="font-bold text-white">{c.name}</h3><p className="text-xs text-[#d4af37]">{c.className} · <span className="font-mono">{c.code}</span></p></div>
            {onEdit && <Btn small icon={Edit2} onClick={() => onEdit(c)}>Change</Btn>}
          </div>
          <ul className="space-y-1.5 text-sm text-emerald-50/85">
            <li className="flex items-center gap-2"><Clock size={14} className="text-[#d4af37]" />{c.schedule ?? 'Time not set'}</li>
            <li className="flex items-center gap-2"><MapPin size={14} className="text-[#d4af37]" />{c.room ?? 'Room not set'}</li>
            <li className="flex items-center gap-2">
              {showTeacher ? <><User size={14} className="text-[#d4af37]" />{c.teacherName ?? 'Teacher not assigned yet'}</> : <><Users size={14} className="text-[#d4af37]" />{c.studentCount} student(s)</>}
            </li>
          </ul>
        </article>
      ))}
    </div>
  );
}
