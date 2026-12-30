import { Printer, ScrollText, Wallet } from 'lucide-react';
import { Empty, IconBtn, PageHeader, Panel, Stats, Table } from '@/components/portal/ui';
import { METHODS, birr, periodName } from '@/lib/format';
import { printSlip } from '@/lib/print';
import type { SalaryPaid, Teacher } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

export const printPayslip = (teacher: Teacher, paid: SalaryPaid) =>
  printSlip(`Payslip, ${periodName(paid.period)}`, [
    ['Employee', teacher.fullName], ['Employee No.', teacher.employeeNumber ?? '–'], ['National ID', teacher.nationalId || '–'], ['Reference', paid.reference ?? '–'],
    ['Paid on', paid.paidOn ?? '–'], ['Method', paid.method ? METHODS[paid.method] : '–'], ['Net salary', birr(paid.amount)],
  ]);

export default function MySalaryLedger() {
  const me = useDataStore((s) => s.teachers[0]);
  if (!me) return null;
  return (
    <div className="space-y-5">
      <PageHeader icon={ScrollText} title="Personal Salary Ledger" sub="Payments recorded by the school office" />
      <Stats
        items={[
          { label: 'Monthly base salary', value: birr(me.baseSalary), icon: ScrollText, tone: 'gold' },
          { label: 'Total received', value: birr(me.salaries.reduce((a, s) => a + s.amount, 0)), sub: `${me.salaries.length} month(s)`, icon: Wallet, tone: 'green' },
        ]}
      />
      <Panel title="Payments">
        {me.salaries.length === 0 ? (
          <Empty>No salary payment has been recorded yet.</Empty>
        ) : (
          <Table label="Salary payments" head={['Month', 'Paid on', 'Method', 'Reference', { label: 'Amount', end: true }, { label: '', end: true }]}>
            {me.salaries.map((s) => (
              <tr key={s.period}>
                <td className="font-semibold text-white">{periodName(s.period)}</td>
                <td>{s.paidOn}</td>
                <td>{s.method ? METHODS[s.method] : '–'}</td>
                <td className="font-mono text-xs">{s.reference}</td>
                <td className="text-end whitespace-nowrap">{birr(s.amount)}</td>
                <td className="text-end"><IconBtn label={`Print payslip for ${periodName(s.period)}`} icon={Printer} onClick={() => printPayslip(me, s)} /></td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
