import { useState } from 'react';
import { Edit2, KeyRound, Plus, Shield, Trash2 } from 'lucide-react';
import SlideModal, { FormField, SubmitBtn } from '@/components/SlideModal';
import { Avatar, Badge, Btn, Confirm, CredentialsDialog, Empty, ErrorNote, IconBtn, PageHeader, SearchBox, Table, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { matches } from '@/lib/format';
import type { Admin, Credentials } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';
import { useDataStore } from '@/store/useDataStore';

const blank = { fullName: '', fathersName: '', mothersName: '', phone: '', email: '', address: '', username: '' };
type Form = typeof blank;

export default function AdminRoster() {
  const admins = useDataStore((s) => s.admins);
  const me = useAppStore((s) => s.user)!;
  const { busy, error, run, clearError } = useAction();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Admin | 'new' | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [removing, setRemoving] = useState<Admin | null>(null);
  const [resetting, setResetting] = useState<Admin | null>(null);
  const [issued, setIssued] = useState<{ who: string; credentials: Credentials } | null>(null);

  const list = admins.filter((a) => matches(search, a.fullName, a.username, a.phone, a.email));
  const open = (a: Admin | 'new') => {
    clearError();
    setForm(a === 'new' ? blank : (Object.fromEntries(Object.keys(blank).map((k) => [k, a[k as keyof Form] ?? ''])) as Form));
    setEditing(a);
  };
  const field = (name: keyof Form) => ({ name, value: form[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing === 'new') {
      const made = await run(() => api.post<{ admin: Admin; credentials: Credentials }>('/portal/admins', form), 'Administrator added');
      if (!made) return;
      setEditing(null);
      setIssued({ who: made.admin.fullName, credentials: made.credentials });
    } else if (await run(() => api.put(`/portal/admins/${(editing as Admin).id}`, form), 'Administrator updated')) setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={Shield} title="Administrators" sub="People who can see and change everything">
        <Btn kind="gold" icon={Plus} onClick={() => open('new')}>Add administrator</Btn>
      </PageHeader>
      <div className="glass-card p-4 sm:p-5 space-y-4">
        <SearchBox value={search} onChange={setSearch} placeholder="Search administrators" />
        {list.length === 0 ? <Empty>No administrator matches.</Empty> : (
          <Table label="Administrators" head={['Name', 'Contact', 'Level', 'Last sign-in', { label: '', end: true }]}>
            {list.map((a) => {
              const allowed = me.isSuper || !a.isSuper;
              return (
                <tr key={a.id}>
                  <td><span className="flex items-center gap-3"><Avatar name={a.fullName} /><span><span className="block text-white font-semibold">{a.fullName}{a.id === me.id && ' (you)'}</span><span className="text-xs text-[#d4af37] font-mono">{a.username}</span></span></span></td>
                  <td>{a.phone ?? 'No phone'}<span className="block text-xs text-white/60">{a.email}</span></td>
                  <td><Badge tone={a.isSuper ? 'gold' : 'green'}>{a.isSuper ? 'Super administrator' : 'Administrator'}</Badge></td>
                  <td className="whitespace-nowrap">{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      <IconBtn label={`Edit ${a.fullName}`} icon={Edit2} disabled={!allowed} onClick={() => open(a)} />
                      <IconBtn label={`Reset password for ${a.fullName}`} icon={KeyRound} disabled={!allowed || a.id === me.id} onClick={() => setResetting(a)} />
                      <IconBtn label={`Remove ${a.fullName}`} icon={Trash2} danger disabled={!allowed || a.id === me.id} onClick={() => setRemoving(a)} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
      <SlideModal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add administrator' : 'Edit administrator'}>
        <form onSubmit={save} className="space-y-4">
          <FormField label="Full name" required maxLength={120} {...field('fullName')} />
          <FormField label="Father's name" required maxLength={120} {...field('fathersName')} />
          <FormField label="Mother's name" maxLength={120} {...field('mothersName')} />
          <FormField label="Username" required autoCapitalize="none" minLength={3} maxLength={40} {...field('username')} />
          <FormField label="Phone" type="tel" maxLength={40} {...field('phone')} />
          <FormField label="Email" type="email" maxLength={200} {...field('email')} />
          <FormField label="Address" maxLength={300} {...field('address')} />
          <ErrorNote>{error}</ErrorNote>
          <SubmitBtn label={editing === 'new' ? 'Add administrator' : 'Save changes'} busy={busy} />
        </form>
      </SlideModal>
      <CredentialsDialog who={issued?.who ?? ''} credentials={issued?.credentials ?? null} onClose={() => setIssued(null)} />
      <Confirm open={Boolean(removing)} title="Remove administrator" action="Remove" onClose={() => setRemoving(null)} onConfirm={() => api.delete(`/portal/admins/${removing!.id}`)}>
        <strong className="text-white">{removing?.fullName}</strong> will be signed out and can no longer sign in.
      </Confirm>
      <Confirm open={Boolean(resetting)} title="Reset password" action="Reset password" danger={false} onClose={() => setResetting(null)} onConfirm={async () => setIssued({ who: resetting!.fullName, credentials: await api.post<Credentials>(`/portal/accounts/${resetting!.id}/reset-password`) })}>
        <strong className="text-white">{resetting?.fullName}</strong> will be signed out everywhere and get a new temporary password.
      </Confirm>
    </div>
  );
}
