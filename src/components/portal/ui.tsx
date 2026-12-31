import React, { useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, KeyRound, Loader2, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useDataStore } from '@/store/useDataStore';
import type { Credentials, Status } from '@/lib/types';
import SlideModal, { INPUT } from '../SlideModal';

// ── Saving ──

/**
 * Runs a change on the server. The success message appears only after the server has confirmed the change
 * and the fresh records are on screen; a failure is shown in the form and nothing else happens.
 */
export function useAction() {
  const load = useDataStore((s) => s.load);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async <T,>(work: () => Promise<T>, done?: string | ((result: T) => string), reload = true): Promise<T | undefined> => {
    if (busy) return undefined;
    setBusy(true);
    setError('');
    try {
      const result = await work();
      if (reload) await load();
      if (done) toast.success(typeof done === 'function' ? done(result) : done);
      return result ?? (true as T);
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, clearError: () => setError('') };
}

// ── Layout ──

export function PageHeader({ icon: Icon, title, sub, children }: { icon: LucideIcon; title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="p-2.5 rounded-xl bg-[#d4af37]/10 text-[#d4af37] shrink-0"><Icon size={22} /></div>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#d4af37]">{title}</h1>
          {sub && <p className="text-white/60 text-sm mt-0.5">{sub}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">{children}</div>}
    </div>
  );
}

export function Panel({ title, icon: Icon, action, children, className = '' }: { title?: string; icon?: LucideIcon; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass-card p-5 ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-[#d4af37] font-semibold flex items-center gap-2">{Icon && <Icon size={18} />}{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  gold: 'text-[#d4af37] bg-[#d4af37]/10 border-[#d4af37]/25',
  green: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/25',
  blue: 'text-blue-300 bg-blue-400/10 border-blue-400/25',
  amber: 'text-amber-300 bg-amber-400/10 border-amber-400/25',
  red: 'text-red-300 bg-red-400/10 border-red-400/30',
  grey: 'text-white/70 bg-white/5 border-white/15',
};
export type Tone = keyof typeof TONES;

export function Stats({ items }: { items: { label: string; value: React.ReactNode; sub?: string; icon: LucideIcon; tone: Tone }[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3 sm:gap-4">
      {items.map(({ label, value, sub, icon: Icon, tone }) => (
        <div key={label} className="glass-card p-3 sm:p-4 flex items-center gap-3">
          <div className={`p-2 sm:p-2.5 rounded-xl border shrink-0 ${TONES[tone]}`}><Icon size={20} /></div>
          <div className="min-w-0">
            <p className="text-white/60 text-xs font-semibold">{label}</p>
            <p className="text-lg sm:text-xl font-bold text-white leading-tight break-words">{value}</p>
            {sub && <p className="text-white/50 text-xs mt-0.5">{sub}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

export const Badge = ({ tone, children }: { tone: Tone; children: React.ReactNode }) => (
  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

export const STATUS_TONE: Record<Status, Tone> = { Present: 'green', Absent: 'red', Permission: 'amber' };
export const StatusBadge = ({ status }: { status: Status }) => <Badge tone={STATUS_TONE[status]}>{status}</Badge>;

export const Avatar = ({ name }: { name: string }) => (
  <span aria-hidden className="w-9 h-9 rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/30 text-[#d4af37] inline-flex items-center justify-center font-bold text-sm shrink-0">
    {name.charAt(0).toUpperCase()}
  </span>
);

export function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="py-10 px-4 text-center text-white/60 text-sm space-y-4">
      <p>{children}</p>
      {action}
    </div>
  );
}

export const ErrorNote = ({ children }: { children?: React.ReactNode }) =>
  children ? (
    <div role="alert" className="flex items-start gap-2 text-red-200 text-sm bg-red-500/15 border border-red-400/35 rounded-xl px-4 py-3">
      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  ) : null;

export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <div role="status" className="py-12 flex items-center justify-center gap-2 text-emerald-100/70 text-sm">
    <Loader2 size={18} className="animate-spin" /> {label}
  </div>
);

// ── Controls ──

const KINDS = {
  gold: 'btn-gold font-bold',
  plain: 'bg-white/5 border border-white/15 text-white/85 hover:bg-white/10 hover:text-white font-semibold',
  danger: 'bg-red-500/15 border border-red-400/30 text-red-200 hover:bg-red-500/25 font-semibold',
};

export function Btn({ kind = 'plain', icon: Icon, busy, small, children, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KINDS; icon?: LucideIcon; busy?: boolean; small?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${small ? 'px-3 py-1.5 text-xs min-h-8' : 'px-4 py-2.5 text-sm min-h-10'} ${KINDS[kind]} ${className}`}
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={15} />}
      {children}
    </button>
  );
}

export function IconBtn({ label, icon: Icon, danger, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...props}
      className={`p-2 rounded-lg border transition-colors disabled:opacity-40 ${danger ? 'bg-red-500/10 border-red-400/25 text-red-300 hover:bg-red-500/25' : 'bg-white/5 border-white/10 text-white/75 hover:text-white hover:bg-white/15'}`}
    >
      <Icon size={15} />
    </button>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1 min-w-52">
      <Search size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none" />
      <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} !ps-10`} />
    </div>
  );
}

export function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [value: string, label: string][] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} !w-auto max-w-full`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

// ── Tables ──

export function Table({ head, children, label }: { head: (string | { label: string; end?: boolean })[]; children: React.ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-start text-sm [&_td]:px-3 [&_td]:py-2.5 [&_tbody_tr]:border-t [&_tbody_tr]:border-white/8 [&_tbody_tr:hover]:bg-white/5">
        <thead className="bg-[#042c22] text-[#d4af37]">
          <tr>
            {head.map((h, i) => {
              const { label: text, end } = typeof h === 'string' ? { label: h, end: false } : h;
              return <th key={i} scope="col" className={`px-3 py-3 font-semibold whitespace-nowrap ${end ? 'text-end' : 'text-start'}`}>{text || <span className="sr-only">Actions</span>}</th>;
            })}
          </tr>
        </thead>
        <tbody className="text-emerald-50/90">{children}</tbody>
      </table>
    </div>
  );
}

export function usePages<T>(items: T[], size = 12) {
  const [wanted, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(wanted, pages);
  const from = (page - 1) * size;
  const pager = items.length > size && (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 pt-3 text-sm text-white/65">
      <span>{from + 1} to {Math.min(from + size, items.length)} of {items.length}</span>
      <span className="flex items-center gap-2">
        <IconBtn label="Previous page" icon={ChevronLeft} disabled={page === 1} onClick={() => setPage(page - 1)} />
        <span>Page {page} of {pages}</span>
        <IconBtn label="Next page" icon={ChevronRight} disabled={page === pages} onClick={() => setPage(page + 1)} />
      </span>
    </nav>
  );
  return { shown: items.slice(from, from + size), pager, setPage };
}

// ── Dialogs ──

export function Confirm({ open, title, children, action, danger = true, onConfirm, onClose }: { open: boolean; title: string; children: React.ReactNode; action: string; danger?: boolean; onConfirm: () => Promise<unknown>; onClose: () => void }) {
  const { busy, error, run, clearError } = useAction();
  const close = () => {
    clearError();
    onClose();
  };
  return (
    <SlideModal open={open} onClose={close} title={title}>
      <div className="space-y-5 text-sm text-emerald-50/85 leading-relaxed">
        <div>{children}</div>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex gap-3">
          <Btn onClick={close} className="flex-1">Cancel</Btn>
          <Btn kind={danger ? 'danger' : 'gold'} busy={busy} className="flex-1" onClick={async () => (await run(onConfirm)) !== undefined && close()}>{action}</Btn>
        </div>
      </div>
    </SlideModal>
  );
}

/** The only time a temporary password is visible. The server keeps just its hash. */
export function CredentialsDialog({ who, credentials, onClose, children }: { who: string; credentials: Credentials | null; onClose: () => void; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(`Username: ${credentials?.username}\nTemporary password: ${credentials?.password}`).then(() => setCopied(true), () => toast.error('Copying is blocked by this browser. Write it down instead.'));
  };
  return (
    <SlideModal open={Boolean(credentials)} onClose={() => { setCopied(false); onClose(); }} title="Sign-in details">
      <div className="space-y-5 text-sm text-emerald-50/85">
        <p>Give these to <strong className="text-white">{who}</strong>. The password is shown only this once, and must be changed at first sign-in.</p>
        <dl className="glass-card p-5 space-y-3">
          <div><dt className="text-white/60 text-xs">Username</dt><dd className="font-mono text-lg text-white select-all" data-testid="new-username">{credentials?.username}</dd></div>
          <div><dt className="text-white/60 text-xs">Temporary password</dt><dd className="font-mono text-lg text-[#d4af37] select-all" data-testid="new-password">{credentials?.password}</dd></div>
        </dl>
        <Btn kind="gold" icon={copied ? Check : Copy} onClick={copy} className="w-full">{copied ? 'Copied' : 'Copy both'}</Btn>
        <p className="flex gap-2 text-xs text-white/60"><KeyRound size={14} className="shrink-0" /> If it gets lost, use “Reset password” on their record to make a new one.</p>
        {children && <section className="pt-5 border-t border-white/10 space-y-4"><h3 className="text-[#d4af37] font-semibold">Connect Telegram</h3>{children}</section>}
      </div>
    </SlideModal>
  );
}
