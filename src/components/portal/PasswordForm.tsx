import { useState } from 'react';
import { api } from '@/lib/api';
import { FormField, SubmitBtn } from '../SlideModal';
import { ErrorNote, useAction } from './ui';

export default function PasswordForm({ username, onDone }: { username: string; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const differs = again !== '' && again !== next;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) return;
    if (await run(() => api.post('/auth/change-password', { currentPassword: current, newPassword: next }), 'Password changed', false)) {
      setCurrent('');
      setNext('');
      setAgain('');
      onDone();
    }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <FormField label="Current password" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <FormField label="New password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" hint="At least 8 characters." value={next} onChange={(e) => setNext(e.target.value)} />
      <FormField label="New password again" type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      <ErrorNote>{differs ? 'The two new passwords are different.' : error}</ErrorNote>
      <SubmitBtn label="Change password" busy={busy} />
    </form>
  );
}
