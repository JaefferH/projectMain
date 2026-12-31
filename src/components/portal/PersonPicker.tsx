import { useState } from 'react';
import { matches } from '@/lib/format';
import { Avatar, Badge, Btn, SearchBox } from './ui';

export interface Person {
  id: string;
  name: string;
  detail: string;
  connected: boolean;
  /** Other text that finds this person, such as an ID or phone number. */
  search: (string | null | undefined)[];
}

const SHOWN = 6;

const Who = ({ person }: { person: Person }) => (
  <>
    <Avatar name={person.name} />
    <span className="min-w-0 flex-1 text-start">
      <span className="block text-sm font-semibold text-white break-words">{person.name}</span>
      <span className="block text-xs text-white/60 break-words">{person.detail}</span>
    </span>
    <Badge tone={person.connected ? 'green' : 'grey'}>{person.connected ? 'Connected' : 'Not connected'}</Badge>
  </>
);

/** Finds one person by typing. A school has too many students for a dropdown. */
export default function PersonPicker({ label, placeholder, people, value, onChange }: { label: string; placeholder: string; people: Person[]; value: Person | null; onChange: (person: Person | null) => void }) {
  const [search, setSearch] = useState('');
  const all = search.trim() ? people.filter((p) => matches(search, p.name, ...p.search)) : [];
  // People with that name come before people found through a guardian, class or phone number.
  const named = (p: Person) => Number(matches(search, p.name));
  const found = all.sort((a, b) => named(b) - named(a));
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <p className="text-sm font-medium text-white/85">{label}</p>
      {value ? (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10">
          <Who person={value} />
          <Btn small onClick={() => { setSearch(''); onChange(null); }}>Change</Btn>
        </div>
      ) : (
        // Enter picks a lone result; it must never submit the form around the picker.
        <div className="space-y-2" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); if (found.length === 1) onChange(found[0]); } }}>
          <SearchBox value={search} onChange={setSearch} placeholder={placeholder} />
          {found.length > 0 && (
            <ul className="rounded-xl border border-white/10 divide-y divide-white/10 overflow-hidden">
              {found.slice(0, SHOWN).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onChange(p)} className="w-full flex flex-wrap items-center gap-3 p-3 hover:bg-white/10 focus-visible:bg-white/10"><Who person={p} /></button>
                </li>
              ))}
            </ul>
          )}
          <p role="status" className="text-xs text-white/55">
            {!search.trim() ? 'Type a name to find them.' : !found.length ? 'Nobody found. Check the spelling.' : found.length > SHOWN ? `Showing ${SHOWN} of ${found.length}. Type more to narrow it down.` : ''}
          </p>
        </div>
      )}
    </div>
  );
}
