import { useState } from 'react';
import { KeyRound, Settings, UserRound } from 'lucide-react';
import PasswordForm from '@/components/portal/PasswordForm';
import { FormField, SelectField, SubmitBtn } from '@/components/SlideModal';
import { ErrorNote, PageHeader, Panel, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { useAppStore } from '@/store/useAppStore';

export default function AccountSettings() {
  const user = useAppStore((s) => s.user)!;
  const setUser = useAppStore((s) => s.setUser);
  const { busy, error, run } = useAction();
  const p = user.profile;
  const [form, setForm] = useState({ fullName: p.fullName, mothersName: p.mothersName ?? '', gender: p.gender ?? '', email: p.email ?? '', phone: p.phone ?? '', address: p.address ?? '', username: user.username });
  const locked = user.role === 'student';
  const field = (name: keyof typeof form) => ({ name, value: form[name], disabled: locked, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [name]: e.target.value })) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const me = await run(() => api.patch<Me>('/auth/profile', { ...form, gender: form.gender || null }), 'Profile saved');
    if (me) setUser(me);
  };
  return (
    <div className="space-y-5">
      <PageHeader icon={Settings} title="Account Settings" sub={`Signed in as ${user.username}`} />
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <Panel title="My details" icon={UserRound}>
          <form onSubmit={save} className="space-y-4">
            {locked && <p className="text-sm text-white/65">The school office keeps these details. Ask them if something needs to change.</p>}
            <FormField label="Full name" required maxLength={120} {...field('fullName')} />
            <FormField label="Username" required autoCapitalize="none" maxLength={40} {...field('username')} />
            <FormField label="Mother's name" maxLength={120} {...field('mothersName')} />
            <SelectField label="Gender" {...field('gender')}><option value="">Not recorded</option><option value="MALE">Male</option><option value="FEMALE">Female</option></SelectField>
            <FormField label="Email" type="email" maxLength={200} {...field('email')} />
            <FormField label="Phone" type="tel" maxLength={40} {...field('phone')} />
            <FormField label="Address" maxLength={300} {...field('address')} />
            <ErrorNote>{error}</ErrorNote>
            {!locked && <SubmitBtn label="Save details" busy={busy} />}
          </form>
        </Panel>
        <Panel title="Change password" icon={KeyRound}>
          <p className="text-sm text-white/65 mb-4">Every other device signed in to your account is signed out.</p>
          <PasswordForm username={user.username} onDone={() => {}} />
        </Panel>
      </div>
    </div>
  );
}
