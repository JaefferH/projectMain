import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, MessageSquare } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { SelectField, TextareaField } from '@/components/SlideModal';
import { api } from '@/lib/api';
import { languages, translate, useI18n } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n';
import { telegramGuide } from '@/lib/telegramGuide';
import type { Invite } from '@/lib/telegramGuide';
import { Btn, ErrorNote, Loading } from './ui';

/** Steps and the personal link in one message, for someone who is not at the office. The wording can be changed before copying. */
function GuideMessage({ invite }: { invite: Invite }) {
  const { lang: screenLang } = useI18n();
  const [lang, setLang] = useState<Lang>(screenLang);
  const write = (l: Lang) => telegramGuide(l, invite, translate('school.name', l));
  const [message, setMessage] = useState(() => write(screenLang));
  const [copied, setCopied] = useState(false);
  const change = (text: string) => {
    setMessage(text);
    setCopied(false);
  };
  const copy = () => navigator.clipboard.writeText(message).then(() => setCopied(true), () => toast.error('Copying is blocked by this browser. Select the message instead.'));
  return (
    <div className="pt-4 border-t border-white/10 space-y-3">
      <p><strong className="text-white">Not at the office?</strong> Copy this message and send it to {invite.for} by SMS, WhatsApp or Telegram. Their link is already in it.</p>
      <SelectField label="Message language" value={lang} onChange={(e) => { const l = e.target.value as Lang; setLang(l); change(write(l)); }}>
        {languages.map((l) => <option key={l.code} value={l.code}>{l.code === 'en' ? 'English' : l.label}</option>)}
      </SelectField>
      <TextareaField label="Message to send" rows={9} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} value={message} onChange={(e) => change(e.target.value)} />
      <Btn kind="gold" icon={copied ? Check : Copy} onClick={copy} className="w-full">{copied ? 'Message copied' : 'Copy message'}</Btn>
    </div>
  );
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
      {/* The white margin of 4 squares is part of the code: many cameras can't find it without one. */}
      <div className="w-fit max-w-full mx-auto rounded-xl overflow-hidden bg-white"><QRCodeSVG value={invite.url} size={264} level="M" marginSize={4} className="block max-w-full h-auto" title={`Telegram link for ${invite.for}`} /></div>
      <p className="font-mono text-xs text-[#d4af37] break-all select-all" data-testid="telegram-link">{invite.url}</p>
      <Btn icon={copied ? Check : Copy} onClick={copy} className="w-full">{copied ? 'Copied' : 'Copy Telegram link'}</Btn>
      <p className="flex gap-2 text-xs text-white/60"><MessageSquare size={14} className="shrink-0" /> Works once, for {invite.validDays} days. You can make a new one on the Telegram Messages page.</p>
      <GuideMessage key={invite.code} invite={invite} />
    </div>
  );
}
