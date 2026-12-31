import assert from "node:assert/strict";
import { createServer } from "node:http";
import { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { Api, Client, newStudent, newTeacher, school, startApi } from "./helpers";

let api: Api;
let s: Awaited<ReturnType<typeof school>>;
let student: any;
let pupil: Client;
let course: any;
const sent: any[] = [];
const TOKEN = "123456789:AAFakeTokenForTests_0123456789-abcd";

// Stands in for Telegram, so tests never message anyone.
const telegram = createServer((req, res) => {
  const method = req.url!.split("/").pop()!;
  if (method.startsWith("get")) {
    const known = req.url!.startsWith(`/bot${TOKEN}/`);
    res.writeHead(known ? 200 : 404, { "Content-Type": "application/json" });
    return void res.end(JSON.stringify(known ? { ok: true, result: method === "getMe" ? { username: "school_bot" } : { url: "https://school.example/hook", pending_update_count: 0 } } : { ok: false, description: "Not Found" }));
  }
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    const blocked = body.chat_id === "999";
    if (!blocked) sent.push(body);
    res.writeHead(blocked ? 403 : 200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(blocked ? { ok: false, description: "bot was blocked by the user" } : { ok: true }));
  });
});

before(async () => {
  await new Promise<void>((r) => telegram.listen(0, r));
  api = await startApi("office", {
    TELEGRAM_BOT_TOKEN: `HTTP API: ${TOKEN}`, TELEGRAM_WEBHOOK_SECRET: "hook-secret", TELEGRAM_API_BASE: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`,
  });
  s = await school(api);
  course = await s.admin.ok("POST", "/portal/courses", { name: "Seerah", classId: s.a.id, teacherId: s.t1.teacher.id });
  const made = await s.admin.ok("POST", "/portal/students", newStudent(s.a.id, { leadTeacherId: s.t1.teacher.id }));
  student = made.student;
  pupil = await api.signIn(made.credentials.username, made.credentials.password);
});
after(async () => {
  telegram.close();
  await api.stop();
});

const pay = (amount: unknown, extra = {}) => ({ studentId: student.id, amount, method: "CASH", date: "2026-10-01", ...extra });
const fees = async () => (await s.admin.data()).students.find((x: any) => x.id === student.id).fees;

test("fees: payments add up, get a receipt, and reach the student and the ledger", async () => {
  const { receipts } = await s.admin.ok("POST", "/portal/payments", pay(400));
  assert.match(receipts[0].receiptNumber, /^RCP-MAIN-\d{4}-0001$/);
  assert.deepEqual(await fees(), { totalFee: 1000, amountPaid: 400, previousBalance: 0, balance: 600 });
  assert.equal((await pupil.data()).students[0].fees.balance, 600);
  assert.ok((await s.admin.ok("GET", "/portal/ledger")).some((e: any) => e.source === "fee" && e.amount === 400));
});

test("fees: overpaying, zero, negative and three-decimal amounts are refused", async () => {
  assert.match(await s.admin.no(409, "POST", "/portal/payments", pay(600.01)), /Only ETB 600/);
  for (const bad of [0, -5, 1.005, "abc"]) await s.admin.no(400, "POST", "/portal/payments", pay(bad));
  assert.equal((await fees()).amountPaid, 400);
});

test("fees: two clerks taking the last payment at once can't both succeed", async () => {
  const all = await Promise.all([1, 2, 3].map(() => s.admin.call("POST", "/portal/payments", pay(600))));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409]);
  assert.deepEqual(await fees(), { totalFee: 1000, amountPaid: 1000, previousBalance: 0, balance: 0 });
});

test("fees: the fee can't drop below what was paid, and a mistaken payment can be removed", async () => {
  await s.admin.no(409, "PUT", `/portal/students/${student.id}`, newStudent(s.a.id, { totalFee: 900 }));
  await s.admin.ok("PUT", `/portal/students/${student.id}`, newStudent(s.a.id, { totalFee: 1200, leadTeacherId: s.t1.teacher.id }));
  const record = await s.admin.ok("GET", `/portal/students/${student.id}/record`);
  const last = record.terms[0].fees.payments.find((p: any) => p.amount === 600);
  await s.admin.ok("DELETE", `/portal/payments/${last.id}`);
  assert.equal((await fees()).balance, 800);
});

test("salaries: paid once per month, shown in the ledger, and reversible", async () => {
  const path = `/portal/teachers/${s.t1.teacher.id}/salaries`;
  const pair = await Promise.all([1, 2].map(() => s.admin.call("POST", path, { period: "2026-09", method: "CASH" })));
  assert.deepEqual(pair.map((r) => r.status).sort(), [201, 409]);
  await s.admin.ok("POST", path, { period: "2025-09", method: "BANK_TRANSFER" });
  await s.admin.no(400, "POST", path, { period: "2026-13", method: "CASH" });
  const teacher = await api.signIn(s.t1.credentials.username, s.t1.credentials.password);
  assert.deepEqual((await teacher.data()).teachers[0].salaries.map((x: any) => [x.period, x.amount]), [["2026-09", 5000], ["2025-09", 5000]]);
  await s.admin.ok("DELETE", `${path}/2025-09`);
  await s.admin.no(404, "DELETE", `${path}/2025-09`);
  assert.equal((await s.admin.ok("GET", "/portal/ledger")).filter((e: any) => e.source === "salary").length, 1);
  await s.admin.ok("POST", path, { period: "2025-09", method: "CASH" });
});

test("ledger: manual entries can be added, edited, moved between income and expense, and deleted", async () => {
  const entry = { type: "Income", category: "Donation", description: "Friday", amount: 250.5, date: "2026-10-02" };
  let list = await s.admin.ok("POST", "/portal/ledger", entry);
  let e = list.find((x: any) => x.category === "Donation");
  list = await s.admin.ok("PUT", `/portal/ledger/${e.source}/${e.id}`, { ...entry, amount: 300 });
  assert.equal(list.find((x: any) => x.id === e.id).amount, 300);
  list = await s.admin.ok("PUT", `/portal/ledger/${e.source}/${e.id}`, { ...entry, type: "Outcome", category: "Repairs" });
  assert.ok(!list.some((x: any) => x.id === e.id));
  e = list.find((x: any) => x.category === "Repairs");
  assert.equal(e.type, "Outcome");
  await s.admin.no(400, "DELETE", `/portal/ledger/salary/${list.find((x: any) => x.source === "salary").id}`);
  list = await s.admin.ok("DELETE", `/portal/ledger/${e.source}/${e.id}`);
  assert.ok(!list.some((x: any) => x.id === e.id));
  await s.admin.no(404, "DELETE", `/portal/ledger/${e.source}/${e.id}`);
});

test("staff attendance: saved per day and replaced, not duplicated", async () => {
  const records = [{ teacherId: s.t1.teacher.id, status: "Present" }, { teacherId: s.t2.teacher.id, status: "Permission" }];
  await s.admin.ok("PUT", "/portal/staff-attendance", { date: "2026-10-01", records });
  await s.admin.ok("PUT", "/portal/staff-attendance", { date: "2026-10-01", records: [{ ...records[0], status: "Absent" }] });
  const saved = await s.admin.ok("GET", "/portal/staff-attendance?date=2026-10-01");
  assert.deepEqual(Object.fromEntries(saved.map((r: any) => [r.teacherId, r.status])), { [s.t1.teacher.id]: "Absent", [s.t2.teacher.id]: "Permission" });
  await s.admin.no(409, "PUT", "/portal/staff-attendance", { date: "2026-10-01", records: [{ teacherId: student.id, status: "Present" }] });
});

test("classes and courses: duplicates and deletions that would lose records are refused", async () => {
  await s.admin.no(409, "POST", "/portal/classes", { grade: "grade 1", section: "a" });
  await s.admin.no(409, "DELETE", `/portal/classes/${s.a.id}`);
  await s.admin.no(400, "PUT", `/portal/courses/${course.id}`, { name: "Seerah", classId: s.a.id, teacherId: "missing" });
  await s.admin.no(409, "POST", "/portal/courses", { name: "seerah", classId: s.a.id });
  await s.admin.ok("PUT", "/portal/attendance", { courseId: course.id, date: "2026-10-01", records: [{ studentId: student.id, status: "Present" }] });
  await s.admin.no(409, "DELETE", `/portal/courses/${course.id}`);
  await s.admin.no(409, "PUT", `/portal/courses/${course.id}`, { name: "Seerah", classId: s.b.id });
  const spare = await s.admin.ok("POST", "/portal/courses", { name: "Arabic", classId: s.b.id });
  await s.admin.ok("DELETE", `/portal/courses/${spare.id}`);
  const list = await s.admin.ok("POST", "/portal/classes", { grade: "Empty" });
  await s.admin.ok("DELETE", `/portal/classes/${list.find((c: any) => c.name === "Empty").id}`);
});

test("announcements reach only their audience, until they expire", async () => {
  const teacher = await api.signIn(s.t1.credentials.username, "correct-horse-1");
  const add = (title: string, extra: object) => s.admin.ok("POST", "/portal/announcements", { title, content: "Text", audience: "ALL", ...extra });
  await add("Everyone", {});
  await add("Teachers", { audience: "TEACHER" });
  await add("Class A", { audience: "STUDENT", classId: s.a.id });
  await add("Class B", { audience: "STUDENT", classId: s.b.id });
  await add("Old", { expiresOn: "2026-01-01" });
  const titles = async (c: Client) => (await c.data()).announcements.map((a: any) => a.title).sort();
  assert.deepEqual(await titles(pupil), ["Class A", "Everyone"]);
  assert.deepEqual(await titles(teacher), ["Everyone", "Teachers"]);
  const list = (await s.admin.data()).announcements;
  assert.equal(list.length, 5);
  await s.admin.ok("DELETE", `/portal/announcements/${list.find((a: any) => a.title === "Everyone").id}`);
  assert.deepEqual(await titles(pupil), ["Class A"]);
});

test("Telegram: codes link once, messages are personal, and failures are reported honestly", async () => {
  assert.match(await s.admin.no(409, "POST", "/portal/telegram/broadcast", { target: "guardians", message: "Hi" }), /No message was sent/);
  const { code } = await s.admin.ok("POST", "/portal/telegram/link-codes", { profileId: student.id });
  const hook = (chat: number, text: string, secret = "hook-secret") =>
    new api.Client().call("POST", "/telegram/webhook", { message: { chat: { id: chat }, text } }, { "X-Telegram-Bot-Api-Secret-Token": secret });
  assert.equal((await hook(555, `/link ${code}`, "guess")).status, 403);
  assert.equal((await hook(555, `/link ${code}`)).status, 200);
  assert.equal((await hook(777, `/link ${code}`)).status, 200);
  assert.deepEqual((await api.prisma.telegramLink.findMany()).map((l) => l.chatId), ["555"]);
  sent.length = 0;
  await s.admin.ok("PUT", `/portal/teachers/${s.t2.teacher.id}`, newTeacher({ fullName: "Blocked", telegramChatId: "999" }));
  assert.deepEqual(await s.admin.ok("POST", "/portal/telegram/broadcast", { target: "guardians", message: "Dear [Parent Name], about [Student Name] <3" }), { sent: 1, failed: 0, notConnected: 0 });
  assert.equal(sent[0].text, "Dear Yusuf Ali, about Amina Yusuf <3");
  assert.deepEqual(await s.admin.ok("POST", "/portal/telegram/broadcast", { target: "teachers", message: "Hi" }), { sent: 0, failed: 1, notConnected: 1 });
  for (const command of ["/start", "/status", "/children", "/child_fees", "/child_grades", "/child_attendance", "/menu", "/help"]) {
    sent.length = 0;
    await hook(555, command);
    assert.ok(sent.length > 0, `${command} got no answer`);
    assert.match(sent[0].text, /[\u1200-\u137F]/, `${command} has no Amharic`);
    assert.match(sent[0].text, /[A-Za-z]{4}/, `${command} has no English`);
  }
});

test("Telegram: the link shown at registration connects in one tap, also for someone already connected", async () => {
  const start = async (chat: number, url: string) => {
    sent.length = 0;
    const text = `/start ${new URL(url).searchParams.get("start")}`;
    await new api.Client().call("POST", "/telegram/webhook", { message: { chat: { id: chat }, text } }, { "X-Telegram-Bot-Api-Secret-Token": "hook-secret" });
    return sent[0].text as string;
  };
  const invite = (profileId: string) => s.admin.ok("POST", "/portal/telegram/link-codes", { profileId });

  const { teacher } = await s.admin.ok("POST", "/portal/teachers", newTeacher({ fullName: "Linked Teacher" }));
  const forTeacher = await invite(teacher.id);
  assert.match(forTeacher.url, /^https:\/\/t\.me\/school_bot\?start=link_[A-Z0-9-]{1,59}$/);
  assert.deepEqual([forTeacher.for, forTeacher.student, forTeacher.bot], ["Linked Teacher", null, "school_bot"]);
  assert.match(await start(600, forTeacher.url), /Successfully linked as <b>STAFF/);
  assert.match(await start(601, forTeacher.url), /already used/);

  // The same person is also a parent: their chat is already known to the bot, and the new link must still work.
  const { student: child } = await s.admin.ok("POST", "/portal/students", newStudent(s.b.id, { fullName: "Second Child", guardian: { name: "Linked Teacher", phone: "+251911000099" } }));
  const row = async () => (await s.admin.data()).students.find((x: any) => x.id === child.id);
  assert.equal((await row()).guardian.telegramLinked, false);
  const forGuardian = await invite(child.id);
  assert.equal(forGuardian.student, "Second Child");
  assert.match(await start(600, forGuardian.url), /linked as guardian/);
  assert.equal((await row()).guardian.telegramLinked, true);
  const chats = (await api.prisma.telegramLink.findMany({ where: { chatId: "600" } })).map((l) => l.linkType).sort();
  assert.deepEqual(chats, ["GUARDIAN", "STAFF"]);

  await s.admin.ok("DELETE", `/portal/students/${child.id}`);
  await s.admin.ok("DELETE", `/portal/teachers/${teacher.id}`);
});

test("Telegram: a message can go to one student's guardian or one teacher, and to nobody else", async () => {
  const family = async (name: string, chat: string | null) =>
    (await s.admin.ok("POST", "/portal/students", newStudent(s.b.id, { fullName: name, guardian: { name: `Parent of ${name}`, phone: "+251911000077", telegramChatId: chat } }))).student;
  const one = await family("Only Me", "701");
  const other = await family("Not Me", "702");
  const silent = await family("Silent", null);
  const { teacher } = await s.admin.ok("POST", "/portal/teachers", newTeacher({ fullName: "One Teacher", telegramChatId: "703" }));
  const to = (target: string, profileId?: string) => ({ target, profileId, message: "Dear [Parent Name], about [Student Name]" });
  const path = "/portal/telegram/broadcast";

  sent.length = 0;
  assert.deepEqual(await s.admin.ok("POST", path, to("student", one.id)), { sent: 1, failed: 0, notConnected: 0 });
  assert.deepEqual(sent.map((m) => [m.chat_id, m.text]), [["701", "Dear Parent of Only Me, about Only Me"]]);
  sent.length = 0;
  assert.deepEqual(await s.admin.ok("POST", path, to("teacher", teacher.id)), { sent: 1, failed: 0, notConnected: 0 });
  assert.deepEqual(sent.map((m) => m.chat_id), ["703"]);

  sent.length = 0;
  assert.match(await s.admin.no(409, "POST", path, to("student", silent.id)), /Parent of Silent has not connected/);
  await s.admin.no(400, "POST", path, to("student"));
  await s.admin.no(400, "POST", path, to("teacher"));
  await s.admin.no(404, "POST", path, to("teacher", one.id));
  await s.admin.no(404, "POST", path, to("student", teacher.id));
  await pupil.no(403, "POST", path, to("student", one.id));
  assert.equal(sent.length, 0);

  for (const x of [one, other, silent]) await s.admin.ok("DELETE", `/portal/students/${x.id}`);
  await s.admin.no(404, "POST", path, to("student", one.id));
  await s.admin.ok("DELETE", `/portal/teachers/${teacher.id}`);
});

test("Telegram: a token pasted with extra text works, and a wrong one is reported without showing it", async () => {
  const { env, findTelegramToken } = await import("../src/config/env");
  assert.equal(TOKEN.split(":")[1].length, 35);
  for (const pasted of [TOKEN, `bot${TOKEN}`, `HTTPAPI:${TOKEN}`, `HTTP API:\n${TOKEN}\n`, `"${TOKEN}"`, `TELEGRAM_BOT_TOKEN=${TOKEN}`, `https://api.telegram.org/bot${TOKEN}/getMe`, `https://api.telegram.org/bot${TOKEN.replace(":", "%3A")}/setWebhook?url=x`, `${TOKEN.slice(0, 20)} ${TOKEN.slice(20)}`, `Use this token: ${TOKEN} Keep it safe`]) {
    assert.equal(findTelegramToken(pasted), TOKEN, pasted);
  }
  assert.equal(findTelegramToken("  "), undefined);

  const good = await s.admin.ok("GET", "/portal/telegram/status");
  assert.deepEqual(good.bot, { state: "working", username: "school_bot", webhook: "connected" });
  assert.equal(good.configured, true);
  env.telegramBotToken = "987654321:wrong";
  const bad = await s.admin.ok("GET", "/portal/telegram/status");
  assert.equal(bad.bot.state, "refused");
  assert.equal(bad.linkCodes, false);
  assert.doesNotMatch(JSON.stringify([good, bad]), /987654321|123456789/);
  env.telegramBotToken = TOKEN;
  await pupil.no(403, "GET", "/portal/telegram/status");
});

test("closing a term keeps history, carries the school over, and locks the old records", async () => {
  const [first, second] = s.terms;
  const before = await s.admin.data();
  const r = await s.admin.ok("POST", `/portal/terms/${first.id}/close`, { nextTermId: second.id });
  assert.deepEqual(r, { closed: "Semester 1", students: 1, courses: 1 });
  const now = await s.admin.data();
  assert.equal(now.term.name, "Semester 2");
  assert.deepEqual(now.students.map((x: any) => [x.className, x.leadTeacherName]), before.students.map((x: any) => [x.className, x.leadTeacherName]));
  assert.deepEqual(now.students[0].fees, { totalFee: 1200, amountPaid: 0, previousBalance: 800, balance: 2000 });
  assert.equal(now.overview.total, 0);
  assert.match(
    await s.admin.no(409, "PUT", "/portal/attendance", { courseId: course.id, date: "2026-10-01", records: [{ studentId: student.id, status: "Absent" }] }),
    /closed/,
  );
  await s.admin.no(409, "POST", `/portal/terms/${first.id}/close`, {});
  await s.admin.no(409, "POST", `/portal/terms/${first.id}/activate`);
  const record = await pupil.ok("GET", `/portal/students/${student.id}/record`);
  assert.deepEqual(record.terms.map((t: any) => [t.termName, t.closed, t.attendance.total]), [["Semester 2, 2026/2027", false, 0], ["Semester 1, 2026/2027", true, 1]]);
  // The oldest debt is settled first, across terms.
  const { receipts } = await s.admin.ok("POST", "/portal/payments", pay(1000));
  assert.deepEqual(receipts.map((x: any) => x.amount), [800, 200]);
});

test("a closed term can be read as a whole, and only once it is closed", async () => {
  const [first, second] = s.terms;
  const path = `/portal/terms/${first.id}/archive`;
  const archive = await s.admin.ok("GET", path);
  assert.deepEqual([archive.term.name, archive.term.yearName], ["Semester 1", "2026/2027"]);
  const mine = archive.students.find((x: any) => x.id === student.id);
  assert.equal(mine.className, s.a.name);
  assert.equal(mine.attendance.total, 1);
  // The debt of the closed term was settled later; the archive shows it as paid.
  assert.deepEqual([mine.fees.total, mine.fees.paid, mine.fees.balance], [1200, 1200, 0]);
  assert.deepEqual(mine.fees.payments.map((p: any) => p.amount), [400, 800]);
  const record = await s.admin.ok("GET", `/portal/students/${student.id}/record`);
  const old = record.terms.find((t: any) => t.closed);
  assert.deepEqual(mine.results.map((r: any) => [r.courseId, r.total, r.complete]), old.grades.map((g: any) => [g.courseId, g.total, g.complete]));
  const { comments, more } = await s.admin.ok("GET", `${path}/comments`);
  assert.equal(more, false);
  assert.equal(comments.length, old.grades.filter((g: any) => g.comment).length);

  await s.admin.no(409, "GET", `/portal/terms/${second.id}/archive`);
  await s.admin.no(409, "GET", `/portal/terms/${second.id}/archive/comments`);
  await s.admin.no(404, "GET", "/portal/terms/nope/archive");
  await pupil.no(403, "GET", path);
});

test("closed term results: averages, missing marks, a class change and students who left", async () => {
  const term = s.terms[1].id;
  const [x, y] = await Promise.all(["Hana", "Idris"].map((fullName) => s.admin.ok("POST", "/portal/students", newStudent(s.b.id, { fullName, totalFee: 0 })).then((r: any) => r.student)));
  const make = (name: string, classId: string) => s.admin.ok("POST", "/portal/courses", { name, classId, teacherId: s.t1.teacher.id });
  const [fiqhB, arabicB, fiqhA] = [await make("Fiqh", s.b.id), await make("Arabic", s.b.id), await make("Fiqh", s.a.id)];
  const mark = (courseId: string, studentId: string, m: (number | null)[], comment = "") =>
    s.admin.ok("PUT", "/portal/grades", { courseId, records: [{ studentId, quiz1: m[0], quiz2: m[1], midExam: m[2], finalExam: m[3], comment }] });
  await mark(fiqhB.id, x.id, [10, 10, 20, 30], "Good");
  await mark(arabicB.id, x.id, [15, 15, 30, 31]);
  await mark(fiqhB.id, y.id, [10, null, 20, null]);
  // Idris moves to class A and finishes Fiqh there, then leaves.
  await s.admin.ok("PUT", `/portal/students/${y.id}`, newStudent(s.a.id, { fullName: "Idris", totalFee: 0 }));
  await mark(fiqhA.id, y.id, [10, 10, 20, 20]);
  await s.admin.ok("DELETE", `/portal/students/${y.id}`);
  await s.admin.ok("POST", `/portal/terms/${term}/close`, {});

  const { students, classes, courses } = await s.admin.ok("GET", `/portal/terms/${term}/archive`);
  const find = (id: string) => students.find((z: any) => z.id === id);
  assert.deepEqual([find(x.id).average, find(x.id).marks, find(x.id).left], [80.5, "complete", false]);
  // Seerah in class A was never marked for Idris, so his marks are incomplete; the abandoned Fiqh does not count.
  assert.deepEqual([find(y.id).average, find(y.id).marks, find(y.id).left], [60, "incomplete", true]);
  assert.deepEqual(find(y.id).results.filter((r: any) => r.counted).map((r: any) => r.courseId), [fiqhA.id]);
  assert.equal(find(student.id).marks, "none");
  assert.deepEqual(classes.map((c: any) => c.name), [s.a.name, s.b.name]);
  assert.equal(courses.length, 4);
  const { comments } = await s.admin.ok("GET", `/portal/terms/${term}/archive/comments`);
  assert.deepEqual(comments, [{ studentId: x.id, courseId: fiqhB.id, comment: "Good" }]);
});

test("closing the last term without a next one leaves the school safely without a term", async () => {
  const d = await s.admin.data();
  assert.equal(d.term, null);
  assert.match(await s.admin.no(409, "POST", "/portal/students", newStudent(s.a.id)), /no active term/);
  assert.equal((await pupil.data()).students.length, 1);
});
