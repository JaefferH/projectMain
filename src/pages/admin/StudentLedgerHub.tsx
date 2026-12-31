import { useState } from 'react';
import { ArchiveRestore, Archive, Download, Edit2, Eye, KeyRound, Plus, Users, Wallet, UserCheck, School } from 'lucide-react';
import SlideModal, { FormField, SelectField, SubmitBtn } from '@/components/SlideModal';
import StudentDossier from '@/components/StudentDossier';
import PaymentDialog from '@/components/portal/PaymentDialog';
import { Avatar, Badge, Btn, Confirm, CredentialsDialog, Empty, ErrorNote, Filter, IconBtn, PageHeader, SearchBox, Stats, Table, useAction, usePages } from '@/components/portal/ui';
import TelegramInvite from '@/components/portal/TelegramInvite';
import { api } from '@/lib/api';
import { exportWorkbook } from '@/lib/exportWorkbook';
import { birr, matches, today } from '@/lib/format';
import type { Credentials, Student } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

const blank = {
  fullName: '', fathersName: '', mothersName: '', gender: '', phone: '', address: '', admissionDate: today(), classId: '', leadTeacherId: '', totalFee: '0',
  guardianName: '', relationship: 'Father', guardianPhone: '', telegramChatId: '',
};
type Form = typeof blank;

const toForm = (s: Student): Form => ({
  fullName: s.fullName, fathersName: s.fathersName, mothersName: s.mothersName ?? '', gender: s.gender ?? '', phone: s.phone ?? '', address: s.address ?? '',
  admissionDate: s.admissionDate ?? today(), classId: s.classId ?? '', leadTeacherId: s.leadTeacherId ?? '', totalFee: String(s.fees?.totalFee ?? 0),
  guardianName: s.guardian?.name ?? '', relationship: s.guardian?.relationship ?? 'Father', guardianPhone: s.guardian?.phone ?? '', telegramChatId: s.guardian?.telegramChatId ?? '',
});

const toBody = ({ guardianName, relationship, guardianPhone, telegramChatId, gender, totalFee, ...rest }: Form) => ({
  ...rest,
  gender: gender || null,
  totalFee: Number(totalFee || 0),
  guardian: { name: guardianName, relationship, phone: guardianPhone, telegramChatId },
});

export function FeeBadge({ student }: { student: Student }) {
  if (!student.fees) return null;
  const { balance, totalFee, previousBalance, amountPaid } = student.fees;
  if (totalFee + previousBalance === 0) return <Badge tone="grey">No fee set</Badge>;
  if (balance <= 0) return <Badge tone="green">Paid</Badge>;
  return <Badge tone={amountPaid > 0 ? 'amber' : 'red'}>{birr(balance)} due</Badge>;
}

export default function StudentLedgerHub() {
  const { students, classes, teachers, term } = useDataStore();
  const setScreen = useAppStore((s) => s.setScreen);
  const { busy, error, run, clearError } = useAction();
  const archive = useAction();
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [fee, setFee] = useState('');
  const [sort, setSort] = useState('name');
  const [archived, setArchived] = useState<Student[] | null>(null);
  const [editing, setEditing] = useState<Student | 'new' | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [viewing, setViewing] = useState<string | null>(null);
  const [paying, setPaying] = useState<Student | null>(null);
  const [removing, setRemoving] = useState<Student | null>(null);
  const [resetting, setResetting] = useState<Student | null>(null);
  const [issued, setIssued] = useState<{ who: string; credentials: Credentials; telegram?: { id: string; linked: boolean } } | null>(null);

  const list = (archived ?? students)
    .filter((s) => matches(search, s.fullName, s.registrationNumber, s.fathersName, s.phone, s.guardian?.name, s.guardian?.phone))
    .filter((s) => archived || !classId || (classId === 'none' ? !s.classId : s.classId === classId))
    .filter((s) => archived || !teacherId || (teacherId === 'none' ? !s.leadTeacherId : s.leadTeacherId === teacherId))
    .filter((s) => archived || !fee || (fee === 'due' ? (s.fees?.balance ?? 0) > 0 : (s.fees?.balance ?? 0) <= 0))
    .sort((a, b) =>
      sort === 'id' ? a.registrationNumber.localeCompare(b.registrationNumber)
      : sort === 'balance' ? (b.fees?.balance ?? 0) - (a.fees?.balance ?? 0)
      : sort === 'newest' ? b.createdAt.localeCompare(a.createdAt)
      : a.fullName.localeCompare(b.fullName),
    );
  const { shown, pager, setPage } = usePages(list);
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  const open = (s: Student | 'new') => {
    clearError();
    setForm(s === 'new' ? { ...blank, classId: classId && classId !== 'none' ? classId : '' } : toForm(s));
    setEditing(s);
  };
  const field = (name: keyof Form) => ({
    name,
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing === 'new') {
      const made = await run(() => api.post<{ student: Student; credentials: Credentials }>('/portal/students', toBody(form)), (r) => `${r.student.fullName} registered as ${r.student.registrationNumber}`);
      if (!made) return;
      setEditing(null);
      setIssued({ who: made.student.fullName, credentials: made.credentials, telegram: { id: made.student.id, linked: Boolean(made.student.guardian?.telegramLinked) } });
    } else if (editing) {
      if (await run(() => api.put(`/portal/students/${editing.id}`, toBody(form)), 'Student record updated')) setEditing(null);
    }
  };

  const showArchive = async () => {
    if (archived) return setArchived(null);
    const rows = await archive.run(() => api.get<Student[]>('/portal/students?archived=true'), undefined, false);
    if (rows) setArchived(rows);
  };

  const exportList = () =>
    exportWorkbook('Students', {
      Students: list.map((s) => ({
        'Student ID': s.registrationNumber, 'Full name': s.fullName, "Father's name": s.fathersName, "Mother's name": s.mothersName, Gender: s.gender, Class: s.className,
        Teacher: s.leadTeacherName, Phone: s.phone, Address: s.address, Guardian: s.guardian?.name, 'Guardian phone': s.guardian?.phone, 'Fee this term': s.fees?.totalFee,
        'Paid this term': s.fees?.amountPaid, 'Balance (all terms)': s.fees?.balance,
      })),
    });

  const collected = students.reduce((a, s) => a + (s.fees?.amountPaid ?? 0), 0);
  const owed = students.reduce((a, s) => a + Math.max(0, s.fees?.balance ?? 0), 0);
  const ready = Boolean(term && classes.length);

  return (
    <div className="space-y-5">
      <PageHeader icon={Users} title="Student Enrollments & Guardians" sub={term ? `${term.name}, ${term.yearName}` : 'No active term'}>
        <Btn icon={Download} onClick={exportList}>Export</Btn>
        <Btn icon={archived ? Users : Archive} busy={archive.busy} onClick={showArchive}>{archived ? 'Show active' : 'Show archived'}</Btn>
        <Btn kind="gold" icon={Plus} disabled={!ready} onClick={() => open('new')}>Register student</Btn>
      </PageHeader>
      <ErrorNote>{archive.error}</ErrorNote>
      {!ready && (
        <div className="glass-card">
          <Empty action={<Btn kind="gold" onClick={() => setScreen('admin_academics')}>Open Academic Setup</Btn>}>
            Students are registered into a class. Create {term ? 'a class' : 'the academic year, a term and your classes'} first.
          </Empty>
        </div>
      )}

      <Stats
        items={[
          { label: 'Active students', value: students.length, icon: Users, tone: 'green' },
          { label: 'With a personal teacher', value: students.filter((s) => s.leadTeacherId).length, sub: `of ${students.length}`, icon: UserCheck, tone: 'blue' },
          { label: 'Classes', value: classes.length, icon: School, tone: 'gold' },
          { label: 'Fees collected this term', value: birr(collected), sub: `${birr(owed)} still owed`, icon: Wallet, tone: 'amber' },
        ]}
      />

      <div className="glass-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-3">
          <SearchBox value={search} onChange={filter(setSearch)} placeholder="Search name, student ID, guardian or phone" />
          {!archived && (
            <>
              <Filter label="Class" value={classId} onChange={filter(setClassId)} options={[['', 'All classes'], ...classes.map((c): [string, string] => [c.id, c.name]), ['none', 'No class this term']]} />
              <Filter label="Teacher" value={teacherId} onChange={filter(setTeacherId)} options={[['', 'All teachers'], ...teachers.map((t): [string, string] => [t.id, t.fullName]), ['none', 'No personal teacher']]} />
              <Filter label="Fees" value={fee} onChange={filter(setFee)} options={[['', 'All fees'], ['due', 'Balance due'], ['paid', 'Nothing due']]} />
            </>
          )}
          <Filter label="Sort by" value={sort} onChange={setSort} options={[['name', 'Sort: Name'], ['id', 'Sort: Student ID'], ['balance', 'Sort: Balance due'], ['newest', 'Sort: Newest']]} />
        </div>

        {shown.length === 0 ? (
          <Empty>{archived ? 'No archived students.' : students.length ? 'No student matches these filters.' : 'No students registered yet.'}</Empty>
        ) : (
          <Table label="Students" head={['Student', 'Class', 'Teacher', 'Guardian', 'Fees', { label: '', end: true }]}>
            {shown.map((s) => (
              <tr key={s.id}>
                <td>
                  <button type="button" onClick={() => setViewing(s.id)} className="flex items-center gap-3 text-start group">
                    <Avatar name={s.fullName} />
                    <span>
                      <span className="block font-semibold text-white group-hover:text-[#d4af37]">{s.fullName}</span>
                      <span className="block text-xs font-mono text-[#d4af37]">{s.registrationNumber}</span>
                    </span>
                  </button>
                </td>
                <td>{s.className ?? <Badge tone="amber">No class</Badge>}</td>
                <td>{s.leadTeacherName ?? <span className="text-white/50">Not assigned</span>}</td>
                <td>{s.guardian?.name}<span className="block text-xs text-white/60">{s.guardian?.phone ?? 'No phone'}</span></td>
                <td><FeeBadge student={s} /></td>
                <td>
                  <div className="flex justify-end gap-1.5">
                    <IconBtn label={`View ${s.fullName}`} icon={Eye} onClick={() => setViewing(s.id)} />
                    {archived ? (
                      <Btn small icon={ArchiveRestore} busy={archive.busy} onClick={async () => { if (await archive.run(() => api.post(`/portal/students/${s.id}/restore`), `${s.fullName} restored`)) setArchived(null); }}>Restore</Btn>
                    ) : (
                      <>
                        <IconBtn label={`Record payment for ${s.fullName}`} icon={Wallet} disabled={(s.fees?.balance ?? 0) <= 0} onClick={() => setPaying(s)} />
                        <IconBtn label={`Edit ${s.fullName}`} icon={Edit2} onClick={() => open(s)} />
                        <IconBtn label={`Reset password for ${s.fullName}`} icon={KeyRound} onClick={() => setResetting(s)} />
                        <IconBtn label={`Archive ${s.fullName}`} icon={Archive} danger onClick={() => setRemoving(s)} />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {pager}
      </div>

      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Register student' : 'Edit student'}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Full name" required maxLength={120} {...field('fullName')} />
          <FormField label="Father's name" required maxLength={120} {...field('fathersName')} />
          <FormField label="Mother's name" maxLength={120} {...field('mothersName')} />
          <SelectField label="Gender" {...field('gender')}>
            <option value="">Not recorded</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </SelectField>
          <h3 className="text-[#d4af37] font-semibold pt-2 border-t border-white/10">Class and teacher</h3>
          <SelectField label="Class (grade and section)" required {...field('classId')} hint="The student joins every course taught to this class.">
            <option value="">Choose a class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.studentCount}{c.capacity ? ` of ${c.capacity}` : ''} students)</option>
            ))}
          </SelectField>
          <SelectField label="Personal teacher" {...field('leadTeacherId')} hint="This teacher sees the student right away, along with the teachers of the class.">
            <option value="">No personal teacher</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
          </SelectField>
          <FormField label="Tuition fee this term (ETB)" type="number" min="0" step="0.01" required {...field('totalFee')} />
          <FormField label="Admission date" type="date" required {...field('admissionDate')} />
          <h3 className="text-[#d4af37] font-semibold pt-2 border-t border-white/10">Contact and guardian</h3>
          <FormField label="Student phone" type="tel" maxLength={40} {...field('phone')} />
          <FormField label="Address" maxLength={300} {...field('address')} />
          <FormField label="Guardian name" maxLength={120} hint="Left empty, the father's name is used." {...field('guardianName')} />
          <FormField label="Relationship" maxLength={60} {...field('relationship')} />
          <FormField label="Guardian phone" type="tel" maxLength={40} {...field('guardianPhone')} />
          <FormField label="Guardian Telegram chat ID" inputMode="numeric" hint="Optional. Leave it empty: a Telegram link is made when you register someone." {...field('telegramChatId')} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label={editing === 'new' ? 'Register student' : 'Save changes'} busy={busy} />
        </form>
      </SlideModal>

      <StudentDossier studentId={viewing} onClose={() => setViewing(null)} />
      <PaymentDialog student={paying} onClose={() => setPaying(null)} />
      <CredentialsDialog who={issued?.who ?? ''} credentials={issued?.credentials ?? null} onClose={() => setIssued(null)}>
        {issued?.telegram && (issued.telegram.linked ? <p>The guardian's Telegram is already connected.</p> : <TelegramInvite profileId={issued.telegram.id} />)}
      </CredentialsDialog>

      <Confirm open={Boolean(removing)} title="Archive student" action="Archive student" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/students/${removing!.id}`)}>
        <strong className="text-white">{removing?.fullName}</strong> will leave their class and can no longer sign in. Grades, attendance and receipts are kept, and you can restore the student at any time.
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

