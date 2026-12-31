import { translate } from './i18n';
import type { Lang } from './i18n';

export interface Invite {
  code: string;
  url: string;
  /** The bot's username, without the @. */
  bot: string;
  for: string;
  /** Set when the link is for this student's guardian, and empty for a teacher. */
  student: string | null;
  validDays: number;
}

type Words = (i: Invite) => { hello: string; why: string; steps: string[]; help: string; note: string };

const WORDS: Record<Lang, Words> = {
  en: (i) => ({
    hello: `As-salamu alaykum ${i.for},`,
    why: i.student
      ? `Please connect your Telegram to the school, to receive messages about ${i.student}.`
      : 'Please connect your Telegram to the school, to receive its messages.',
    steps: [`Open this link:\n${i.url}`, 'Press START at the bottom of the screen.', 'Wait for the answer "Successfully linked". You are done.'],
    help: `If the link does not work, open @${i.bot} in Telegram and send this:\n/link ${i.code}`,
    note: `This link is only for you. It works once, within ${i.validDays} days. If it has expired, ask the school office for a new one.`,
  }),
  am: (i) => ({
    hello: `አሰላሙ አለይኩም ${i.for}፣`,
    why: i.student ? `ስለ ${i.student} መልእክት እንዲደርስዎ እባክዎ ቴሌግራምዎን ከትምህርት ቤቱ ጋር ያገናኙ።` : 'የትምህርት ቤቱ መልእክት እንዲደርስዎ እባክዎ ቴሌግራምዎን ያገናኙ።',
    steps: [`ይህን ሊንክ ይክፈቱ፦\n${i.url}`, 'ከታች ያለውን START የሚለውን ይጫኑ።', '"በተሳካ ሁኔታ ተገናኝተዋል" የሚል መልስ ሲመጣ ጨርሰዋል።'],
    help: `ሊንኩ ካልሰራ በቴሌግራም @${i.bot} ን ከፍተው ይህን ይላኩ፦\n/link ${i.code}`,
    note: `ይህ ሊንክ ለእርስዎ ብቻ ነው። በ${i.validDays} ቀን ውስጥ አንድ ጊዜ ብቻ ይሰራል። ጊዜው ካለፈ ከትምህርት ቤቱ ቢሮ አዲስ ይጠይቁ።`,
  }),
  ar: (i) => ({
    hello: `السلام عليكم ${i.for}،`,
    why: i.student ? `نرجو ربط تيليجرام الخاص بكم بالمدرسة لتصلكم الرسائل المتعلقة بـ ${i.student}.` : 'نرجو ربط تيليجرام الخاص بكم بالمدرسة لتصلكم رسائلها.',
    steps: [`افتحوا هذا الرابط:\n${i.url}`, 'اضغطوا على START في أسفل الشاشة.', 'انتظروا الرد "Successfully linked"، وبذلك يكتمل الربط.'],
    help: `إذا لم يعمل الرابط، افتحوا @${i.bot} في تيليجرام وأرسلوا:\n/link ${i.code}`,
    note: `هذا الرابط خاص بكم، ويعمل مرة واحدة خلال ${i.validDays} أيام. إذا انتهت مدته فاطلبوا رابطاً جديداً من مكتب المدرسة.`,
  }),
};

/** The first one is what the office gets unless it chooses another. */
export const GUIDES: { label: string; langs: Lang[] }[] = [
  { label: 'Amharic and English', langs: ['am', 'en'] },
  { label: 'Amharic', langs: ['am'] },
  { label: 'English', langs: ['en'] },
  { label: 'Arabic', langs: ['ar'] },
];

/** A message the office can send to someone who is not there to scan the code, once in each language. */
export const telegramGuide = (langs: Lang[], invite: Invite) =>
  langs
    .map((lang) => {
      const { hello, why, steps, help, note } = WORDS[lang](invite);
      return [hello, why, ...steps.map((s, n) => `${n + 1}. ${s}`), help, note, translate('school.name', lang)].join('\n\n');
    })
    .join('\n\n――――――――\n\n');
