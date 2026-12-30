import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { METHODS, birr, today } from '@/lib/format';
import type { Student } from '@/lib/types';
import SlideModal, { FormField, SelectField, SubmitBtn } from '../SlideModal';
import { ErrorNote, useAction } from './ui';

export default function PaymentDialog({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const { busy, error, run, clearError } = useAction();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setAmount('');
    setNotes('');
    setDate(today());
    clearError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const done = await run(
      () => api.post<{ receipts: { receiptNumber: string }[] }>('/portal/payments', { studentId: student!.id, amount: Number(amount), method, date, notes }),
      (r) => `Payment saved. Receipt ${r.receipts.map((x) => x.receiptNumber).join(', ')}`,
    );
    if (done) onClose();
  };

  return (
    <SlideModal open={Boolean(student)} onClose={onClose} title="Record fee payment">
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-emerald-50/85">
          <strong className="text-white">{student?.fullName}</strong> owes <strong className="text-[#d4af37]">{birr(student?.fees?.balance ?? 0)}</strong>
          {(student?.fees?.previousBalance ?? 0) > 0 && <>, including {birr(student!.fees!.previousBalance)} from earlier terms, which is settled first</>}.
        </p>
        <FormField label="Amount (ETB)" type="number" min="0.01" max={student?.fees?.balance} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        <SelectField label="Method" value={method} onChange={(e) => setMethod(e.target.value)}>
          {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </SelectField>
        <FormField label="Date" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        <FormField label="Notes" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <ErrorNote>{error}</ErrorNote>
        <SubmitBtn label="Save payment" busy={busy} />
      </form>
    </SlideModal>
  );
}
