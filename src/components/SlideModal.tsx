import React, { useEffect, useId, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, X } from 'lucide-react';

interface SlideModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}

/** Slide-over panel. Closes with the X, the backdrop or Escape, and returns focus to where it was. */
export default function SlideModal({ open, onClose, title, wide, children }: SlideModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')].filter((el) => !(el as HTMLButtonElement).disabled);
      const [first, last] = [items[0], items[items.length - 1]];
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            key="panel"
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, x: 60 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 60 }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            className={`fixed top-0 end-0 h-dvh w-full ${wide ? 'max-w-3xl' : 'max-w-md'} z-50 flex flex-col shadow-2xl border-s border-[#d4af37]/30 outline-none text-start`}
            style={{ background: 'linear-gradient(160deg, #042f22 0%, #031e16 60%, #020f0a 100%)' }}
          >
            <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#d4af37]/80 to-transparent shrink-0" />
            <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#d4af37]/15 shrink-0">
              <h2 id={titleId} className="text-lg font-bold text-white">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-white/60 hover:text-[#d4af37] hover:bg-white/10">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-6">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ── Form fields ──

export const INPUT =
  'w-full bg-black/40 border border-[#d4af37]/25 rounded-xl px-4 py-2.5 text-white placeholder-white/35 text-sm transition-colors ' +
  'hover:border-[#d4af37]/40 focus:outline-none focus:ring-2 focus:ring-[#d4af37]/60 disabled:opacity-50 [color-scheme:dark] [&>option]:bg-[#042f22]';

function Labelled({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-white/85">
        {label}
        {required && <span className="text-[#d4af37]"> *</span>}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-white/55">{hint}</p>}
    </div>
  );
}

type Extra = { label: string; hint?: string };

export function FormField({ label, hint, ...props }: Extra & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Labelled label={label} hint={hint} required={props.required}>
      {(id) => <input id={id} {...props} className={INPUT} />}
    </Labelled>
  );
}

export function SelectField({ label, hint, children, ...props }: Extra & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Labelled label={label} hint={hint} required={props.required}>
      {(id) => <select id={id} {...props} className={INPUT}>{children}</select>}
    </Labelled>
  );
}

export function TextareaField({ label, hint, ...props }: Extra & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Labelled label={label} hint={hint} required={props.required}>
      {(id) => <textarea id={id} {...props} className={`${INPUT} resize-y`} />}
    </Labelled>
  );
}

export function SubmitBtn({ label, busy }: { label: string; busy?: boolean }) {
  return (
    <button type="submit" disabled={busy} className="btn-gold w-full flex items-center justify-center gap-2 font-bold py-3 rounded-xl disabled:opacity-60">
      {busy && <Loader2 size={16} className="animate-spin" />}
      {busy ? 'Saving…' : label}
    </button>
  );
}
