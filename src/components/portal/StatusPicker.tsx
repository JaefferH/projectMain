import type { Status } from '@/lib/types';

const OPTIONS: [Status, string][] = [
  ['Present', 'bg-emerald-500 text-[#021a12]'],
  ['Absent', 'bg-red-500 text-white'],
  ['Permission', 'bg-amber-400 text-[#021a12]'],
];

export default function StatusPicker({ name, value, onChange, disabled }: { name: string; value?: Status; onChange: (s: Status) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={`Attendance for ${name}`} className="inline-flex rounded-xl overflow-hidden border border-white/15">
      {OPTIONS.map(([status, active]) => (
        <button
          key={status} type="button" role="radio" aria-checked={value === status} disabled={disabled} onClick={() => onChange(status)}
          className={`px-3 min-h-10 text-xs font-bold transition-colors ${value === status ? active : 'bg-black/25 text-white/70 hover:bg-white/10'}`}
        >
          {status}
        </button>
      ))}
    </div>
  );
}
