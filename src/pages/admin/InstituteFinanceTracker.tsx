import { useCallback, useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Download, Edit2, Landmark, Plus, Scale, Trash2 } from 'lucide-react';
import SlideModal, { FormField, INPUT, SelectField, SubmitBtn } from '@/components/SlideModal';
import { Badge, Btn, Confirm, Empty, ErrorNote, Filter, IconBtn, Loading, PageHeader, Panel, SearchBox, Stats, Table, useAction, usePages } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { birr, matches, today } from '@/lib/format';
import type { LedgerEntry } from '@/lib/types';

const blank = () => ({ type: 'Income', category: '', description: '', amount: '', date: today() });
const SUGGESTED = { Income: ['Donation', 'Registration Fee', 'Zakat', 'Book Sales'], Outcome: ['Utilities', 'Maintenance', 'Learning Materials', 'Rent', 'Transport'] };

export default function InstituteFinanceTracker() {
  const { busy, error, run, clearError } = useAction();
  const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
  const [readError, setReadError] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState<LedgerEntry | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [removing, setRemoving] = useState<LedgerEntry | null>(null);

  const read = useCallback(() => {
    setReadError('');
    api.get<LedgerEntry[]>('/portal/ledger').then(setEntries, (e) => setReadError(e.message));
  }, []);
  useEffect(read, [read]);

  const list = (entries ?? [])
    .filter((e) => matches(search, e.category, e.description, e.reference))
    .filter((e) => (!type || e.type === type) && (!from || e.date >= from) && (!to || e.date <= to));
  const { shown, pager, setPage } = usePages(list, 15);
  const total = (kind: string) => list.filter((e) => e.type === kind).reduce((a, e) => a + e.amount, 0);
  const income = total('Income');
  const spent = total('Outcome');
  const byCategory = Object.entries(list.reduce<Record<string, number>>((all, e) => ({ ...all, [`${e.type}|${e.category}`]: (all[`${e.type}|${e.category}`] ?? 0) + e.amount }), {})).sort((a, b) => b[1] - a[1]);

  const open = (e: LedgerEntry | 'new') => {
    clearError();
    setForm(e === 'new' ? blank() : { type: e.type, category: e.category, description: e.description, amount: String(e.amount), date: e.date });
    setEditing(e);
  };
  const field = (name: keyof ReturnType<typeof blank>) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...form, amount: Number(form.amount) };
    const rows = await run(() => (editing === 'new' ? api.post<LedgerEntry[]>('/portal/ledger', body) : api.put<LedgerEntry[]>(`/portal/ledger/${(editing as LedgerEntry).source}/${(editing as LedgerEntry).id}`, body)), 'Ledger entry saved', false);
    if (rows) {
      setEntries(rows);
      setEditing(null);
    }
  };
  const reset = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  return (
    <div className="space-y-5">
      <PageHeader icon={Landmark} title="Institute Finance & Ledger" sub="Fee payments and salaries appear here by themselves">
        <Btn icon={Download} disabled={!list.length} onClick={() => exportWorkbook('Ledger', { Ledger: list.map((e) => ({ Date: e.date, Type: e.type, Category: e.category, Description: e.description, Amount: e.amount, Reference: e.reference })) })}>Export</Btn>
        <Btn kind="gold" icon={Plus} onClick={() => open('new')}>Add entry</Btn>
      </PageHeader>
      {readError && <div className="space-y-3"><ErrorNote>{readError}</ErrorNote><Btn onClick={read}>Try again</Btn></div>}
      {!entries && !readError && <Loading />}
      {entries && (
        <>
          <Stats
            items={[
              { label: 'Income', value: birr(income), icon: ArrowDownCircle, tone: 'green' },
              { label: 'Expenses and payroll', value: birr(spent), icon: ArrowUpCircle, tone: 'red' },
              { label: 'Net balance', value: birr(income - spent), sub: from || to || type || search ? 'For the filtered entries' : 'All time', icon: Scale, tone: income >= spent ? 'gold' : 'amber' },
            ]}
          />
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap gap-3 items-center">
              <SearchBox value={search} onChange={reset(setSearch)} placeholder="Search category, description or reference" />
              <Filter label="Type" value={type} onChange={reset(setType)} options={[['', 'Income and expenses'], ['Income', 'Income'], ['Outcome', 'Expenses']]} />
              <label className="flex items-center gap-2 text-sm text-white/70">From <input type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} className={`${INPUT} !w-auto`} /></label>
              <label className="flex items-center gap-2 text-sm text-white/70">To <input type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} className={`${INPUT} !w-auto`} /></label>
            </div>
            {shown.length === 0 ? <Empty>{entries.length ? 'No entry matches these filters.' : 'The ledger is empty.'}</Empty> : (
              <Table label="Ledger" head={['Date', 'Type', 'Category', 'Description', { label: 'Amount', end: true }, { label: '', end: true }]}>
                {shown.map((e) => {
                  const manual = e.source === 'revenue' || e.source === 'expense';
                  return (
                    <tr key={`${e.source}${e.id}`}>
                      <td className="whitespace-nowrap">{e.date}</td>
                      <td><Badge tone={e.type === 'Income' ? 'green' : 'red'}>{e.type === 'Income' ? 'Income' : 'Expense'}</Badge></td>
                      <td className="text-white font-medium">{e.category}</td>
                      <td>{e.description || '–'}<span className="block text-xs text-white/50 font-mono">{e.reference}</span></td>
                      <td className={`text-end font-semibold whitespace-nowrap ${e.type === 'Income' ? 'text-emerald-300' : 'text-red-300'}`}>{e.type === 'Income' ? '+' : '−'} {birr(e.amount)}</td>
                      <td>
                        {manual ? (
                          <div className="flex justify-end gap-1.5">
                            <IconBtn label={`Edit ${e.category}, ${e.date}`} icon={Edit2} onClick={() => open(e)} />
                            <IconBtn label={`Delete ${e.category}, ${e.date}`} icon={Trash2} danger onClick={() => setRemoving(e)} />
                          </div>
                        ) : <span className="text-xs text-white/50 block text-end">{e.source === 'fee' ? 'Student record' : 'Payroll'}</span>}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
            {pager}
          </div>
          {byCategory.length > 0 && (
            <Panel title="By category">
              <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
                {byCategory.map(([key, amount]) => {
                  const [kind, name] = key.split('|');
                  return <li key={key} className="flex justify-between gap-3 border-b border-white/8 pb-2"><span className="text-white/85">{name}</span><span className={kind === 'Income' ? 'text-emerald-300' : 'text-red-300'}>{birr(amount)}</span></li>;
                })}
              </ul>
            </Panel>
          )}
        </>
      )}

      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add ledger entry' : 'Edit ledger entry'}>
        <form onSubmit={save} className="space-y-4">
          <SelectField label="Type" {...field('type')}><option value="Income">Income</option><option value="Outcome">Expense</option></SelectField>
          <FormField label="Category" required maxLength={80} list="categories" {...field('category')} />
          <datalist id="categories">{SUGGESTED[form.type as 'Income' | 'Outcome'].map((c) => <option key={c} value={c} />)}</datalist>
          <FormField label="Amount (ETB)" type="number" min="0.01" step="0.01" required {...field('amount')} />
          <FormField label="Date" type="date" max={today()} required {...field('date')} />
          <FormField label="Description" maxLength={300} {...field('description')} />
          <p className="text-xs text-white/60">Record student fees on the Students page and salaries on the Teachers page, so they are not counted twice.</p>
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label="Save entry" busy={busy} />
        </form>
      </SlideModal>
      <Confirm open={Boolean(removing)} title="Delete ledger entry" action="Delete entry" onClose={() => setRemoving(null)} onConfirm={async () => setEntries(await api.delete<LedgerEntry[]>(`/portal/ledger/${removing!.source}/${removing!.id}`))}>
        {removing?.category}, {birr(removing?.amount ?? 0)} on {removing?.date} will be permanently deleted.
      </Confirm>
    </div>
  );
}
