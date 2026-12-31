import { useState } from 'react';
import { Archive, ArchiveRestore, Banknote, BookOpen, Briefcase, Download, Edit2, KeyRound, Plus, Printer, Undo2, UserX, Wallet } from 'lucide-react';
import SlideModal, { FormField, SelectField, SubmitBtn } from '@/components/SlideModal';
import { Avatar, Badge, Btn, Confirm, CredentialsDialog, Empty, ErrorNote, Filter, IconBtn, PageHeader, SearchBox, Stats, Table, useAction, usePages } from '@/components/portal/ui';
import TelegramInvite from '@/components/portal/TelegramInvite';
import { api } from '@/lib/api';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { METHODS, MONTHS, birr, matches, periodName, today } from '@/lib/format';
import { printPayslip } from '@/pages/teacher/MySalaryLedger';
import type { Credentials, Teacher } from '@/lib/types';
import { useDataStore } from '@/store/useDataStore';

const blank = { fullName: '', fathersName: '', mothersName: '', nationalId: '', phone: '', email: '', address: '', telegramChatId: '', baseSalary: '0', username: '' };
type Form = typeof blank;
const toForm = (t: Teacher): Form =>
  Object.fromEntries(Object.keys(blank).map((k) => [k, String(t[k as keyof Teacher] ?? '')])) as Form;

function SalaryDialog({ teacher, onClose }: { teacher: Teacher | null; onClose: () => void }) {
  const { busy, error, run } = useAction();
  const thisYear = Number(today().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [method, setMethod] = useState('CASH');
  const [undoing, setUndoing] = useState<string | null>(null);

  return (
    <>
      <SlideModal wide open={Boolean(teacher)} onClose={onClose} title={`Salary: ${teacher?.fullName ?? ''}`}>
        <div className="space-y-4">
          <p className="text-sm text-emerald-50/85">Base salary <strong className="text-[#d4af37]">{birr(teacher?.baseSalary ?? 0)}</strong> a month. Each month can be paid once.</p>
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y}>{y}</option>)}
            </SelectField>
            <SelectField label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </SelectField>
          </div>
          <ErrorNote>{error}</ErrorNote>
          <Table label={`Salary in ${year}`} head={['Month', 'Status', 'Paid on', { label: 'Amount', end: true }, { label: '', end: true }]}>
            {MONTHS.map((name, i) => {
              const period = `${year}-${String(i + 1).padStart(2, '0')}`;
              const paid = teacher?.salaries.find((s) => s.period === period);
              return (
                <tr key={period}>
                  <td className="font-semibold text-white">{name}</td>
                  <td>{paid ? <Badge tone="green">Paid</Badge> : <Badge tone="grey">Not paid</Badge>}</td>
                  <td className="whitespace-nowrap">{paid ? `${paid.paidOn}, ${paid.method ? METHODS[paid.method] : ''}` : '–'}</td>
                  <td className="text-end whitespace-nowrap">{birr(paid?.amount ?? teacher?.baseSalary ?? 0)}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      {paid ? (
                        <>
                          <IconBtn label={`Print payslip for ${name}`} icon={Printer} onClick={() => printPayslip(teacher!, paid)} />
                          <IconBtn label={`Reverse salary for ${name}`} icon={Undo2} danger onClick={() => setUndoing(period)} />
                        </>
                      ) : (
                        <Btn small icon={Banknote} disabled={busy} onClick={() => run(() => api.post(`/portal/teachers/${teacher!.id}/salaries`, { period, method }), `Salary for ${periodName(period)} recorded`)}>Mark paid</Btn>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      </SlideModal>
      <Confirm open={Boolean(undoing)} title="Reverse salary payment" action="Reverse payment" onClose={() => setUndoing(null)} onConfirm={() => api.delete(`/portal/teachers/${teacher!.id}/salaries/${undoing}`)}>
        The {undoing && periodName(undoing)} payment to {teacher?.fullName} will be cancelled and removed from the ledger.
      </Confirm>
    </>
  );
}

export default function TeacherLedgerHub() {
  const { teachers, courses, students } = useDataStore();
  const { busy, error, run, clearError } = useAction();
  const archive = useAction();
  const [search, setSearch] = useState('');
  const [assigned, setAssigned] = useState('');
  const [archived, setArchived] = useState<Teacher[] | null>(null);
  const [editing, setEditing] = useState<Teacher | 'new' | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Teacher | null>(null);
  const [resetting, setResetting] = useState<Teacher | null>(null);
  const [issued, setIssued] = useState<{ who: string; credentials: Credentials; telegram?: { id: string; linked: boolean } } | null>(null);

  const coursesOf = (id: string) => courses.filter((c) => c.teacherId === id);
  const list = (archived ?? teachers)
    .filter((t) => matches(search, t.fullName, t.username, t.nationalId, t.phone, t.employeeNumber, t.email))
    .filter((t) => archived || !assigned || (assigned === 'yes') === coursesOf(t.id).length > 0);
  const { shown, pager, setPage } = usePages(list);

  const open = (t: Teacher | 'new') => {
    clearError();
    setForm(t === 'new' ? blank : toForm(t));
    setEditing(t);
  };
  const field = (name: keyof Form) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { ...form, baseSalary: Number(form.baseSalary || 0) };
    if (editing === 'new') {
      const made = await run(() => api.post<{ teacher: Teacher; credentials: Credentials }>('/portal/teachers', body), (r) => `${r.teacher.fullName} added`);
      if (!made) return;
      setEditing(null);
      setIssued({ who: made.teacher.fullName, credentials: made.credentials, telegram: { id: made.teacher.id, linked: Boolean(made.teacher.telegramLinked) } });
    } else if (editing && (await run(() => api.put(`/portal/teachers/${editing.id}`, body), 'Teacher record updated'))) setEditing(null);
  };

  const showArchive = async () => {
    if (archived) return setArchived(null);
    const rows = await archive.run(() => api.get<Teacher[]>('/portal/teachers?archived=true'), undefined, false);
    if (rows) setArchived(rows);
  };

  const month = today().slice(0, 7);
  const paidNow = teachers.filter((t) => t.salaries.some((s) => s.period === month)).length;

  return (
    <div className="space-y-5">
      <PageHeader icon={Briefcase} title="Faculty & Employee Profiles" sub="Teachers, their courses and their salaries">
        <Btn icon={Download} onClick={() => exportWorkbook('Teachers', { Teachers: list.map((t) => ({ 'Employee No.': t.employeeNumber, 'Full name': t.fullName, "Father's name": t.fathersName, Username: t.username, 'National ID': t.nationalId, Phone: t.phone, Email: t.email, 'Base salary': t.baseSalary, Courses: coursesOf(t.id).map((c) => `${c.name} (${c.className})`).join(', ') })) })}>Export</Btn>
        <Btn icon={archived ? Briefcase : Archive} busy={archive.busy} onClick={showArchive}>{archived ? 'Show active' : 'Show archived'}</Btn>
        <Btn kind="gold" icon={Plus} onClick={() => open('new')}>Add teacher</Btn>
      </PageHeader>
      <ErrorNote>{archive.error}</ErrorNote>

      <Stats
        items={[
          { label: 'Active teachers', value: teachers.length, icon: Briefcase, tone: 'green' },
          { label: 'Without a course', value: teachers.filter((t) => !coursesOf(t.id).length).length, icon: UserX, tone: 'amber' },
          { label: 'Monthly payroll', value: birr(teachers.reduce((a, t) => a + t.baseSalary, 0)), icon: Wallet, tone: 'gold' },
          { label: `Paid for ${periodName(month)}`, value: `${paidNow} of ${teachers.length}`, icon: Banknote, tone: 'blue' },
        ]}
      />

      <div className="glass-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-3">
          <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, username, National ID or phone" />
          {!archived && <Filter label="Courses" value={assigned} onChange={(v) => { setAssigned(v); setPage(1); }} options={[['', 'All teachers'], ['yes', 'Teaching a course'], ['no', 'Without a course']]} />}
        </div>
        {shown.length === 0 ? (
          <Empty>{archived ? 'No archived teachers.' : teachers.length ? 'No teacher matches.' : 'No teachers added yet.'}</Empty>
        ) : (
          <Table label="Teachers" head={['Teacher', 'Contact', 'Courses', 'Students', { label: 'Base salary', end: true }, { label: '', end: true }]}>
            {shown.map((t) => {
              const mine = coursesOf(t.id);
              const classIds = new Set(mine.map((c) => c.classId));
              return (
                <tr key={t.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={t.fullName} />
                      <div><p className="font-semibold text-white">{t.fullName}</p><p className="text-xs text-[#d4af37] font-mono">{t.employeeNumber} · {t.username}</p></div>
                    </div>
                  </td>
                  <td>{t.phone ?? 'No phone'}<span className="block text-xs text-white/60">{t.email}</span></td>
                  <td>{mine.length ? mine.map((c) => <span key={c.id} className="block whitespace-nowrap">{c.name} <span className="text-white/55 text-xs">{c.className}</span></span>) : <span className="text-white/50">None</span>}</td>
                  <td>{students.filter((s) => s.leadTeacherId === t.id || (s.classId && classIds.has(s.classId))).length}</td>
                  <td className="text-end whitespace-nowrap">{birr(t.baseSalary)}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      {archived ? (
                        <Btn small icon={ArchiveRestore} busy={archive.busy} onClick={async () => { if (await archive.run(() => api.post(`/portal/teachers/${t.id}/restore`), `${t.fullName} restored`)) setArchived(null); }}>Restore</Btn>
                      ) : (
                        <>
                          <IconBtn label={`Salary of ${t.fullName}`} icon={Banknote} onClick={() => setPayingId(t.id)} />
                          <IconBtn label={`Edit ${t.fullName}`} icon={Edit2} onClick={() => open(t)} />
                          <IconBtn label={`Reset password for ${t.fullName}`} icon={KeyRound} onClick={() => setResetting(t)} />
                          <IconBtn label={`Archive ${t.fullName}`} icon={Archive} danger onClick={() => setRemoving(t)} />
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        {pager}
        <p className="text-xs text-white/55 flex items-center gap-1.5"><BookOpen size={13} /> Assign teachers to courses on the Courses page, and to individual students on the Students page.</p>
      </div>

      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add teacher' : 'Edit teacher'}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Full name" required maxLength={120} {...field('fullName')} />
          <FormField label="Father's name" required maxLength={120} {...field('fathersName')} />
          <FormField label="Mother's name" maxLength={120} {...field('mothersName')} />
          <FormField label="National ID" required maxLength={60} {...field('nationalId')} />
          <FormField label="Phone" type="tel" maxLength={40} {...field('phone')} />
          <FormField label="Email" type="email" maxLength={200} {...field('email')} />
          <FormField label="Address" maxLength={300} {...field('address')} />
          <FormField label="Base salary a month (ETB)" type="number" min="0" step="0.01" required {...field('baseSalary')} />
          <FormField label="Username" autoCapitalize="none" maxLength={40} hint={editing === 'new' ? 'Leave empty to use the employee number.' : undefined} {...field('username')} />
          <FormField label="Telegram chat ID" inputMode="numeric" hint="Optional. Leave it empty: a Telegram link is made when you register someone." {...field('telegramChatId')} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label={editing === 'new' ? 'Add teacher' : 'Save changes'} busy={busy} />
        </form>
      </SlideModal>

      <SalaryDialog teacher={teachers.find((t) => t.id === payingId) ?? null} onClose={() => setPayingId(null)} />
      <CredentialsDialog who={issued?.who ?? ''} credentials={issued?.credentials ?? null} onClose={() => setIssued(null)}>
        {issued?.telegram && (issued.telegram.linked ? <p>Their Telegram is already connected.</p> : <TelegramInvite profileId={issued.telegram.id} />)}
      </CredentialsDialog>
      <Confirm open={Boolean(removing)} title="Archive teacher" action="Archive teacher" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/teachers/${removing!.id}`)}>
        <strong className="text-white">{removing?.fullName}</strong> can no longer sign in. Their {coursesOf(removing?.id ?? '').length} course(s) and personal students this term become unassigned, so choose a new teacher for them. Grades, attendance and salary history are kept.
      </Confirm>
      <Confirm
        open={Boolean(resetting)} title="Reset password" action="Reset password" danger={false} onClose={() => setResetting(null)}
        onConfirm={async () => setIssued({ who: resetting!.fullName, credentials: await api.post<Credentials>(`/portal/accounts/${resetting!.id}/reset-password`) })}
      >
        <strong className="text-white">{resetting?.fullName}</strong> will be signed out everywhere and get a new temporary password.
      </Confirm>
    </div>
  );
}
