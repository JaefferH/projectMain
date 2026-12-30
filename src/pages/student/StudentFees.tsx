import { useEffect, useState } from 'react';
import { CheckCircle, Landmark, Printer, Wallet } from 'lucide-react';
import { printReceipt } from '@/components/StudentDossier';
import { Empty, ErrorNote, IconBtn, Loading, PageHeader, Panel, Stats, Table } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { METHODS, birr } from '@/lib/format';
import type { StudentRecord } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

export default function StudentFees() {
  const me = useDataStore((s) => s.students[0]);
  const [record, setRecord] = useState<StudentRecord | null>(null);
  const [error, setError] = useState('');
  const id = me?.id;
  useEffect(() => {
    if (id) api.get<StudentRecord>(`/portal/students/${id}/record`).then(setRecord, (e) => setError(e.message));
  }, [id]);
  if (!me?.fees) return null;
  const { totalFee, amountPaid, previousBalance, balance } = me.fees;
  const payments = record?.terms.flatMap((t) => (t.fees?.payments ?? []).map((p) => ({ ...p, term: t.termName }))) ?? [];
  return (
    <div className="space-y-5">
      <PageHeader icon={Landmark} title="Tuition Fee Ledger" sub="Payments are recorded by the school office" />
      <Stats
        items={[
          { label: 'Fee this term', value: birr(totalFee), icon: Landmark, tone: 'gold' },
          { label: 'Paid this term', value: birr(amountPaid), icon: CheckCircle, tone: 'green' },
          { label: 'Total balance', value: birr(balance), sub: previousBalance > 0 ? `includes ${birr(previousBalance)} from earlier terms` : undefined, icon: Wallet, tone: balance > 0 ? 'amber' : 'green' },
        ]}
      />
      <Panel title="Receipts">
        <ErrorNote>{error}</ErrorNote>
        {!record && !error && <Loading />}
        {record && (payments.length === 0 ? <Empty>No payments yet.</Empty> : (
          <Table label="Receipts" head={['Receipt', 'Term', 'Date', 'Method', { label: 'Amount', end: true }, { label: '', end: true }]}>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-xs">{p.receiptNumber}</td><td>{p.term}</td><td className="whitespace-nowrap">{p.date}</td><td>{METHODS[p.method]}</td>
                <td className="text-end font-semibold whitespace-nowrap">{birr(p.amount)}</td>
                <td className="text-end"><IconBtn label={`Print receipt ${p.receiptNumber}`} icon={Printer} onClick={() => printReceipt(me, p.term, p)} /></td>
              </tr>
            ))}
          </Table>
        ))}
      </Panel>
    </div>
  );
}
