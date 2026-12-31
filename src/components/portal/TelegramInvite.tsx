import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, MessageSquare } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Btn, ErrorNote, Loading } from './ui';

interface Invite {
  code: string;
  url: string;
  for: string;
  validDays: number;
}

/** Makes and shows the one-time link that connects a teacher, or a student's guardian, to the school's Telegram bot. */
export default function TelegramInvite({ profileId }: { profileId: string }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const make = useCallback(async () => {
    setError('');
    try {
      return await api.post<Invite>('/portal/telegram/link-codes', { profileId });
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [profileId]);
  useEffect(() => {
    let current = true;
    setInvite(null);
    setCopied(false);
    void make().then((made) => current && setInvite(made));
    return () => {
      current = false;
    };
  }, [make]);

  if (error) return <div className="space-y-3"><ErrorNote>{error}</ErrorNote><Btn small onClick={() => void make().then(setInvite)}>Try again</Btn></div>;
  if (!invite) return <Loading label="Making the Telegram link…" />;
  const copy = () => navigator.clipboard.writeText(invite.url).then(() => setCopied(true), () => toast.error('Copying is blocked by this browser. Select the link instead.'));
  return (
    <div className="space-y-4 text-sm text-emerald-50/85">
      <p><strong className="text-white">{invite.for}</strong> scans this with their phone camera, or opens the link, then presses <strong className="text-white">Start</strong>.</p>
      <div className="w-fit mx-auto p-3 rounded-xl bg-white"><QRCodeSVG value={invite.url} size={168} title={`Telegram link for ${invite.for}`} /></div>
      <p className="font-mono text-xs text-[#d4af37] break-all select-all" data-testid="telegram-link">{invite.url}</p>
      <Btn icon={copied ? Check : Copy} onClick={copy} className="w-full">{copied ? 'Copied' : 'Copy Telegram link'}</Btn>
      <p className="flex gap-2 text-xs text-white/60"><MessageSquare size={14} className="shrink-0" /> Works once, for {invite.validDays} days. You can make a new one on the Telegram Messages page.</p>
    </div>
  );
}
