import type { ReactNode } from 'react';

export default function ProfileCard({ name, title, children }: { name: string; title: string; children: ReactNode }) {
  return (
    <div className="glass-card p-6 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-start">
      <div aria-hidden className="w-20 h-20 rounded-2xl bg-[#d4af37]/20 border-2 border-[#d4af37]/40 flex items-center justify-center text-[#d4af37] font-bold text-3xl shrink-0">{name.charAt(0).toUpperCase()}</div>
      <div>
        <h1 className="text-2xl font-bold text-white">{title}</h1>
        <div className="mt-2 flex flex-wrap justify-center sm:justify-start gap-x-5 gap-y-1.5 text-sm text-emerald-50/80">{children}</div>
      </div>
    </div>
  );
}
