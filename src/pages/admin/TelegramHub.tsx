import { useCallback, useEffect, useState } from 'react';
import { Key, MessageSquare, Send, Users } from 'lucide-react';
import { SelectField, TextareaField } from '@/components/SlideModal';
import { Btn, Confirm, ErrorNote, Loading, PageHeader, Panel, Stats, useAction } from '@/components/portal/ui';
import { api } from '@/lib/api';
import { useDataStore } from '@/store/useDataStore';

interface Status {
  bot: { state: 'missing' | 'refused' | 'unreachable' | 'working'; username?: string; webhook?: 'connected' | 'missing' | 'failing' };
  configured: boolean;
  linkCodes: boolean;
  guardians: { total: number; linked: number };
  teachers: { total: number; linked: number };
}

const PROBLEMS = {
  missing: 'The bot is not set up. Add TELEGRAM_BOT_TOKEN in Vercel for Production, then redeploy.',
  refused: 'Telegram does not accept the saved bot token, so no message can be sent. Copy the token again from @BotFather, save it as TELEGRAM_BOT_TOKEN in Vercel for Production, then redeploy.',
  unreachable: 'Telegram did not answer just now, so the bot could not be checked. Try again in a minute.',
};

const TEMPLATES = [
  ['Attendance', 'As-salamu alaykum [Parent Name], [Student Name] was marked absent today. Please contact the school office.'],
  ['Classes cancelled', 'URGENT: classes are cancelled tomorrow. We will resume the normal schedule on the next school day.'],
  ['Fee reminder', 'As-salamu alaykum [Parent Name], please be reminded that tuition fees for [Student Name] are now due.'],
];

export default function TelegramHub() {
  const { classes, students, teachers } = useDataStore();
  const send = useAction();
  const link = useAction();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [target, setTarget] = useState('guardians');
  const [classId, setClassId] = useState('');
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState('');
  const [person, setPerson] = useState('');
  const [code, setCode] = useState<{ code: string; for: string } | null>(null);

  const read = useCallback(() => void api.get<Status>('/portal/telegram/status').then(setStatus, (e) => setError(e.message)), []);
  useEffect(read, [read]);

  const audience = target === 'teachers' ? 'every connected teacher' : target === 'class' ? `the guardians of ${classes.find((c) => c.id === classId)?.name ?? 'one class'}` : 'every connected guardian';
  const broadcast = async () => {
    const r = await api.post<{ sent: number; failed: number; notConnected: number }>('/portal/telegram/broadcast', { target, classId: classId || null, message });
    setResult(`Telegram accepted ${r.sent} message(s). ${r.failed} failed. ${r.notConnected} people have not connected Telegram.`);
    if (!r.failed) setMessage('');
  };

  return (
    <div className="space-y-5">
      <PageHeader icon={MessageSquare} title="Telegram Messages" sub="Write to guardians and teachers who connected their Telegram" />
      <ErrorNote>{error}</ErrorNote>
      {!status && !error && <Loading />}
      {status && (
        <>
          {status.bot.state !== 'working' ? (
            <div className="space-y-3"><ErrorNote>{PROBLEMS[status.bot.state]}</ErrorNote><Btn onClick={read}>Check again</Btn></div>
          ) : (
            <Panel title="School bot" icon={MessageSquare}>
              <p className="text-sm text-emerald-50/85">
                The bot works: <a className="text-[#d4af37] font-semibold hover:underline" href={`https://t.me/${status.bot.username}`} target="_blank" rel="noreferrer">@{status.bot.username}</a>
              </p>
              {status.bot.webhook === 'missing' && <div className="mt-3"><ErrorNote>The bot can send, but it cannot receive codes yet. Do the setWebhook step in the go-live guide.</ErrorNote></div>}
              {status.bot.webhook === 'failing' && <div className="mt-3"><ErrorNote>Telegram could not deliver recent messages to the school. Repeat the setWebhook step with the same secret as TELEGRAM_WEBHOOK_SECRET.</ErrorNote></div>}
              {!status.linkCodes && <div className="mt-3"><ErrorNote>TELEGRAM_WEBHOOK_SECRET is missing in Vercel, so codes cannot be made yet.</ErrorNote></div>}
            </Panel>
          )}
          <Stats
            items={[
              { label: 'Guardians connected', value: `${status.guardians.linked} of ${status.guardians.total}`, icon: Users, tone: 'green' },
              { label: 'Teachers connected', value: `${status.teachers.linked} of ${status.teachers.total}`, icon: Users, tone: 'blue' },
            ]}
          />
          <div className="grid lg:grid-cols-3 gap-5 items-start">
            <Panel title="Write a message" icon={Send} className="lg:col-span-2">
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setResult(''); setConfirming(true); }}>
                <SelectField label="Send to" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="guardians">All guardians</option>
                  <option value="class">Guardians of one class</option>
                  <option value="teachers">All teachers</option>
                </SelectField>
                {target === 'class' && (
                  <SelectField label="Class" required value={classId} onChange={(e) => setClassId(e.target.value)}>
                    <option value="">Choose a class</option>
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </SelectField>
                )}
                <div className="flex flex-wrap gap-2">{TEMPLATES.map(([name, text]) => <Btn small key={name} onClick={() => setMessage(text)}>{name}</Btn>)}</div>
                <TextareaField label="Message" required rows={8} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} hint={`${message.length} of 4000. [Parent Name] and [Student Name] are filled in for each family.`} />
                {result && <p role="status" className="text-sm text-emerald-200 bg-emerald-500/10 border border-emerald-400/30 rounded-xl px-4 py-3">{result}</p>}
                <Btn type="submit" kind="gold" icon={Send} busy={send.busy} disabled={!status.configured || !message.trim()}>Send message</Btn>
              </form>
            </Panel>
            <Panel title="Connect someone" icon={Key}>
              <div className="space-y-4 text-sm text-emerald-50/85">
                <p>Make a one-time code. The person sends it to the school's bot and is connected.</p>
                <SelectField label="Person" value={person} onChange={(e) => { setPerson(e.target.value); setCode(null); }}>
                  <option value="">Choose</option>
                  <optgroup label="Guardian of">{students.map((s) => <option key={s.id} value={s.id}>{s.fullName}{s.guardian?.telegramLinked ? ' (connected)' : ''}</option>)}</optgroup>
                  <optgroup label="Teacher">{teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}{t.telegramLinked ? ' (connected)' : ''}</option>)}</optgroup>
                </SelectField>
                <ErrorNote>{link.error}</ErrorNote>
                <Btn icon={Key} busy={link.busy} disabled={!person || !status.linkCodes} onClick={async () => { const made = await link.run(() => api.post<{ code: string; for: string }>('/portal/telegram/link-codes', { profileId: person }), undefined, false); if (made) setCode(made); }}>Make code</Btn>
                {code && <p>{code.for} sends this to the bot within 24 hours: <strong className="block mt-1 font-mono text-[#d4af37] select-all">/link {code.code}</strong></p>}
              </div>
            </Panel>
          </div>
        </>
      )}
      <Confirm open={confirming} title="Send this message?" action="Send now" danger={false} onClose={() => setConfirming(false)} onConfirm={broadcast}>
        It goes to {audience} and can't be taken back.
        <p className="mt-3 p-3 rounded-xl bg-black/30 whitespace-pre-wrap break-words">{message}</p>
      </Confirm>
    </div>
  );
}
