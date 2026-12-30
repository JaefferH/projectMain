import { Bell } from 'lucide-react';
import { useDataStore } from '@/store/useDataStore';
import { Empty, Panel } from './ui';

export default function Notices() {
  const announcements = useDataStore((s) => s.announcements);
  return (
    <Panel title="Announcements" icon={Bell}>
      {announcements.length === 0 ? <Empty>No announcements right now.</Empty> : (
        <ul className="space-y-4">
          {announcements.slice(0, 6).map((a) => (
            <li key={a.id} className="border-s-2 border-[#d4af37]/50 ps-4">
              <p className="font-semibold text-white">{a.title}</p>
              <p className="text-xs text-white/55">{a.date}{a.eventDate && `, event on ${a.eventDate}`}</p>
              <p className="mt-1 text-sm text-emerald-50/85 whitespace-pre-wrap break-words">{a.content}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
