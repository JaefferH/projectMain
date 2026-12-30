import { useCallback, useEffect, useState } from 'react';
import { Printer, Undo2 } from 'lucide-react';
import { api } from '@/lib/api';
import { METHODS, birr } from '@/lib/format';
import { printSlip } from '@/lib/print';
import type { Receipt, StudentRecord } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import GradeTable from './portal/GradeTable';
import { Badge, Btn, Confirm, ErrorNote, IconBtn, Loading, Table } from './portal/ui';
import SlideModal from './SlideModal';

export const printReceipt = (student: { fullName: string; registrationNumber: string }, term: string, p: Receipt) =>
  printSlip(`Fee receipt ${p.receiptNumber}`, [
    ['Student', student.fullName], ['Student ID', student.registrationNumber], ['Term', term], ['Date', p.date], ['Method', METHODS[p.method]],
    ...(p.notes ? [['Notes', p.notes] as [string, string]] : []), ['Amount received', birr(p.amount)],
  ]);

/** A student's whole file, read fresh from the database each time it opens. */
export default function StudentDossier({ studentId, onClose }: { studentId: string | null; onClose: () => void }) {
  const isAdmin = useAppStore((s) => s.user?.role === 'admin');
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [error, setError] = useState('');
  const [undoing, setUndoing] = useState<Receipt | null>(null);

  const read = useCallback(async () => {
    if (!studentId) return;
    setError('');
    try {
      setRecord(await api.get<StudentRecord>(`/portal/students/${studentId}/record`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [studentId]);

  useEffect(() => {
    setRecord(null);
    void read();
  }, [read]);

  const s = record?.student;
  const facts: [string, React.ReactNode][] = s
    ? [
        ['Student ID', s.registrationNumber], ['Class', s.className ?? 'Not enrolled this term'], ['Personal teacher', s.leadTeacherName ?? 'Not assigned'],
        ['Gender', s.gender === 'MALE' ? 'Male' : s.gender === 'FEMALE' ? 'Female' : 'Not recorded'], ['Admitted', s.admissionDate ?? 'Not recorded'], ['Phone', s.phone ?? 'Not recorded'],
        ['Address', s.address ?? 'Not recorded'], ["Father's name", s.fathersName], ["Mother's name", s.mothersName ?? 'Not recorded'],
        ['Guardian', s.guardian ? `${s.guardian.name} (${s.guardian.relationship})` : 'Not recorded'], ['Guardian phone', s.guardian?.phone ?? 'Not recorded'],
        ['Telegram', s.guardian?.telegramLinked ? 'Connected' : 'Not connected'],
      ]
    : [];

  return (
    <>
      <SlideModal wide open={Boolean(studentId)} onClose={onClose} title={s?.fullName ?? 'Student record'}>
        <ErrorNote>{error}</ErrorNote>
        {!record && !error && <Loading />}
        {record && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
              {facts.map(([k, v]) => (
                <div key={k}><dt className="text-white/55 text-xs">{k}</dt><dd className="text-white font-medium break-words">{v}</dd></div>
              ))}
            </dl>
            {record.terms.length === 0 && <p className="text-sm text-white/60">No terms on record.</p>}
            {record.terms.map((t) => (
              <section key={t.termId} className="border-t border-[#d4af37]/20 pt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[#d4af37] font-semibold">{t.termName}</h3>
                  <Badge tone="grey">{t.className}</Badge>
                  {t.closed && <Badge tone="blue">Closed term</Badge>}
                </div>
                <p className="text-sm text-emerald-50/85">
                  Attendance: {t.attendance.total ? `${t.attendance.present} present, ${t.attendance.absent} absent, ${t.attendance.permission} with permission (${Math.round((t.attendance.present / t.attendance.total) * 100)}%)` : 'nothing recorded yet'}
                </p>
                {t.grades.length ? <GradeTable grades={t.grades} /> : <p className="text-sm text-white/60">No grades yet.</p>}
                {t.fees && (
                  <div className="space-y-2 text-sm">
                    <p>Tuition {birr(t.fees.total)}, paid {birr(t.fees.paid)}, <strong className="text-white">balance {birr(t.fees.total - t.fees.paid)}</strong></p>
                    {t.fees.payments.length > 0 && (
                      <Table label={`Payments in ${t.termName}`} head={['Receipt', 'Date', 'Method', { label: 'Amount', end: true }, { label: '', end: true }]}>
                        {t.fees.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="font-mono text-xs">{p.receiptNumber}</td>
                            <td className="whitespace-nowrap">{p.date}</td>
                            <td>{METHODS[p.method]}</td>
                            <td className="text-end font-semibold whitespace-nowrap">{birr(p.amount)}</td>
                            <td>
                              <div className="flex justify-end gap-1.5">
                                <IconBtn label={`Print receipt ${p.receiptNumber}`} icon={Printer} onClick={() => printReceipt(record.student, t.termName, p)} />
                                {isAdmin && <IconBtn label={`Remove payment ${p.receiptNumber}`} icon={Undo2} danger onClick={() => setUndoing(p)} />}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </Table>
                    )}
                  </div>
                )}
              </section>
            ))}
            <Btn onClick={onClose} className="w-full">Close</Btn>
          </div>
        )}
      </SlideModal>
      <Confirm
        open={Boolean(undoing)} title="Remove payment" action="Remove payment" onClose={() => setUndoing(null)}
        onConfirm={async () => { await api.delete(`/portal/payments/${undoing!.id}`); await read(); }}
      >
        Receipt {undoing?.receiptNumber} for {birr(undoing?.amount ?? 0)} will be deleted and the amount will be owed again. Use this only for a payment entered by mistake.
      </Confirm>
    </>
  );
}
