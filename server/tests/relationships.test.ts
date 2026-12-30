import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Api, Client, PASSWORD, newStudent, newTeacher, school, startApi } from "./helpers";

let api: Api;
let s: Awaited<ReturnType<typeof school>>;
let one: Client;
let two: Client;
let pupil: Client;
let studentId: string;
let tajweedA: any;
let fiqhB: any;
const D1 = "2026-10-01";

before(async () => {
  api = await startApi("relations");
  s = await school(api);
  tajweedA = await s.admin.ok("POST", "/portal/courses", { name: "Tajweed", classId: s.a.id, teacherId: s.t1.teacher.id, schedule: "Mon 9:00", room: "1" });
  fiqhB = await s.admin.ok("POST", "/portal/courses", { name: "Fiqh", classId: s.b.id, teacherId: s.t2.teacher.id });
  one = await api.signIn(s.t1.credentials.username, s.t1.credentials.password);
  two = await api.signIn(s.t2.credentials.username, s.t2.credentials.password);
});
after(() => api.stop());

const names = async (c: Client) => (await c.data()).students.map((x: any) => x.fullName).sort();

test("register: the assigned teacher sees the student at once, with class, grade, section and guardian", async () => {
  const made = await s.admin.ok("POST", "/portal/students", newStudent(s.a.id, { leadTeacherId: s.t1.teacher.id }));
  studentId = made.student.id;
  pupil = await api.signIn(made.credentials.username, made.credentials.password);

  // In the database, not only on screen.
  const row = await api.prisma.studentEnrollment.findFirstOrThrow({ where: { studentId }, include: { classroom: true } });
  assert.equal(row.classroomId, s.a.id);
  assert.equal(row.leadTeacherId, s.t1.teacher.id);

  const seen = (await one.data()).students[0];
  assert.deepEqual(
    [seen.fullName, seen.className, seen.grade, seen.section, seen.leadTeacherName, seen.guardian.phone],
    ["Amina Yusuf", "Grade 1 - A", "Grade 1", "A", "Teacher One", "+251911000001"],
  );
  assert.deepEqual(await names(two), []);
  const own = await pupil.data();
  assert.equal(own.students[0].leadTeacherName, "Teacher One");
  assert.equal(own.courses[0].teacherName, "Teacher One");
});

test("attendance and grades from the teacher reach the student and the admin, and survive a new sign-in", async () => {
  await one.ok("PUT", "/portal/attendance", { courseId: tajweedA.id, date: D1, records: [{ studentId, status: "Absent" }] });
  await one.ok("PUT", "/portal/attendance", { courseId: tajweedA.id, date: D1, records: [{ studentId, status: "Present" }] });
  await one.ok("PUT", "/portal/attendance", { courseId: tajweedA.id, date: "2026-10-02", records: [{ studentId, status: "Permission" }] });
  assert.equal(await api.prisma.studentAttendanceRecord.count(), 2, "marking the same day again replaces, not duplicates");
  await one.ok("PUT", "/portal/grades", {
    courseId: tajweedA.id, records: [{ studentId, quiz1: 12.5, quiz2: 14, midExam: 25, finalExam: null, comment: "Good progress" }],
  });

  const again = await api.signIn((await pupil.data()).students[0].username, PASSWORD);
  const d = await again.data();
  assert.deepEqual(d.attendance.map((x: any) => [x.date, x.status]), [["2026-10-02", "Permission"], [D1, "Present"]]);
  assert.deepEqual(d.grades[0].scores, { quiz1: 12.5, quiz2: 14, midExam: 25, finalExam: null });
  assert.equal(d.grades[0].total, 51.5);
  assert.equal(d.grades[0].complete, false);
  assert.equal(d.grades[0].comment, "Good progress");
  const overview = (await s.admin.data()).overview;
  assert.deepEqual([overview.rate, overview.total], [50, 2]);

  await one.ok("PUT", "/portal/grades", { courseId: tajweedA.id, records: [{ studentId, quiz1: null, quiz2: 14, midExam: 25, finalExam: 40 }] });
  const [g] = await one.ok("GET", `/portal/grades?courseId=${tajweedA.id}`);
  assert.deepEqual([g.scores.quiz1, g.total, g.comment], [null, 79, ""]);
});

test("invalid marks and dates are refused and change nothing", async () => {
  const before = await one.ok("GET", `/portal/grades?courseId=${tajweedA.id}`);
  const r = { studentId, quiz1: 1, quiz2: 1, midExam: 1, finalExam: 1 };
  for (const bad of [{ quiz1: 16 }, { quiz1: -1 }, { finalExam: 41 }, { midExam: "x" }]) {
    await one.no(400, "PUT", "/portal/grades", { courseId: tajweedA.id, records: [{ ...r, ...bad }] });
  }
  await one.no(400, "PUT", "/portal/grades", { courseId: tajweedA.id, records: [r, r] });
  await one.no(400, "PUT", "/portal/attendance", { courseId: tajweedA.id, date: "2099-01-01", records: [{ studentId, status: "Present" }] });
  await one.no(400, "PUT", "/portal/attendance", { courseId: tajweedA.id, date: "2026-02-31", records: [{ studentId, status: "Present" }] });
  assert.deepEqual(await one.ok("GET", `/portal/grades?courseId=${tajweedA.id}`), before);
});

test("transfer: moving class and teacher updates every dashboard and keeps the history", async () => {
  await s.admin.ok("PUT", `/portal/students/${studentId}`, newStudent(s.b.id, { leadTeacherId: s.t2.teacher.id }));
  assert.deepEqual(await names(one), []);
  assert.deepEqual(await names(two), ["Amina Yusuf"]);
  await one.no(404, "GET", `/portal/students/${studentId}/record`);
  await one.no(409, "PUT", "/portal/attendance", { courseId: tajweedA.id, date: D1, records: [{ studentId, status: "Absent" }] });
  const d = await pupil.data();
  assert.deepEqual(d.courses.map((c: any) => c.name), ["Fiqh"]);
  assert.equal(d.students[0].leadTeacherName, "Teacher Two");
  const record = await s.admin.ok("GET", `/portal/students/${studentId}/record`);
  assert.equal(record.terms[0].attendance.total, 2);
  assert.equal(record.terms[0].grades[0].courseName, "Tajweed");
  const classes = (await s.admin.data()).classes;
  assert.deepEqual(classes.map((c: any) => c.studentCount), [0, 1]);
});

test("changing only the personal teacher moves access with it", async () => {
  const made = await s.admin.ok("POST", "/portal/students", newStudent(s.b.id, { fullName: "Lead Only", leadTeacherId: s.t1.teacher.id }));
  assert.deepEqual(await names(one), ["Lead Only"]);
  await s.admin.ok("PUT", `/portal/students/${made.student.id}`, newStudent(s.b.id, { fullName: "Lead Only", leadTeacherId: null }));
  assert.deepEqual(await names(one), []);
  await s.admin.ok("DELETE", `/portal/students/${made.student.id}`);
});

test("reassigning a course moves its students and records to the new teacher", async () => {
  await s.admin.ok("PUT", `/portal/courses/${fiqhB.id}`, { name: "Fiqh", classId: s.b.id, teacherId: s.t1.teacher.id });
  await s.admin.ok("PUT", `/portal/students/${studentId}`, newStudent(s.b.id));
  assert.deepEqual(await names(one), ["Amina Yusuf"]);
  assert.deepEqual(await names(two), []);
  assert.deepEqual((await two.data()).courses, []);
  await s.admin.ok("PUT", `/portal/courses/${fiqhB.id}`, { name: "Fiqh", classId: s.b.id, teacherId: s.t2.teacher.id });
});

test("one teacher in several classes, one class with several teachers, many students", async () => {
  const both = await s.admin.ok("POST", "/portal/courses", { name: "Fiqh", classId: s.a.id, teacherId: s.t2.teacher.id });
  for (let i = 0; i < 6; i++) await s.admin.ok("POST", "/portal/students", newStudent(s.a.id, { fullName: `Pupil ${i}`, guardian: { name: "P", phone: `09${i}` } }));
  const d = await two.data();
  assert.equal(d.courses.length, 2);
  assert.equal(d.students.length, 7);
  assert.equal(new Set(d.students.map((x: any) => x.id)).size, 7, "no student listed twice");
  assert.equal((await names(one)).length, 6);
  assert.equal(d.courses.find((c: any) => c.id === both.id).studentCount, 6);
});

test("homeroom teachers see their class, and only one class each", async () => {
  await s.admin.ok("PUT", `/portal/classes/${s.b.id}`, { grade: "Grade 1", section: "B", homeroomTeacherId: s.t1.teacher.id });
  assert.ok((await names(one)).includes("Amina Yusuf"));
  await s.admin.no(409, "PUT", `/portal/classes/${s.a.id}`, { grade: "Grade 1", section: "A", homeroomTeacherId: s.t1.teacher.id });
  await s.admin.ok("PUT", `/portal/classes/${s.b.id}`, { grade: "Grade 1", section: "B" });
  assert.ok(!(await names(one)).includes("Amina Yusuf"));
});

test("a failed registration saves nothing at all", async () => {
  const count = () => Promise.all([api.prisma.user.count(), api.prisma.userProfile.count(), api.prisma.guardian.count(), api.prisma.studentEnrollment.count()]);
  const start = await count();
  const g = { guardian: { name: "New Guardian", phone: "+251999" } };
  await s.admin.no(400, "POST", "/portal/students", newStudent("no-such-class", g));
  await s.admin.no(400, "POST", "/portal/students", newStudent(s.a.id, { ...g, leadTeacherId: "no-such-teacher" }));
  await s.admin.no(400, "POST", "/portal/students", newStudent(s.a.id, { ...g, fullName: "  " }));
  await s.admin.no(400, "POST", "/portal/students", newStudent(s.a.id, { ...g, totalFee: -5 }));
  await s.admin.no(400, "POST", "/portal/students", { ...newStudent(s.a.id), classId: undefined });
  await s.admin.ok("PUT", `/portal/classes/${s.a.id}`, { grade: "Grade 1", section: "A", capacity: 6 });
  assert.match(await s.admin.no(409, "POST", "/portal/students", newStudent(s.a.id, g)), /full/);
  assert.deepEqual(await count(), start);
});

test("two admins registering at the same moment can't overfill a class or share a number", async () => {
  await s.admin.ok("PUT", `/portal/classes/${s.a.id}`, { grade: "Grade 1", section: "A", capacity: 9 });
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => s.admin.call("POST", "/portal/students", newStudent(s.a.id, { fullName: `Rush ${i}` }))));
  assert.equal(all.filter((r) => r.status === 201).length, 3);
  assert.equal(all.filter((r) => r.status === 409).length, 5);
  const numbers = (await api.prisma.userProfile.findMany({ where: { registrationNumber: { not: null } } })).map((p) => p.registrationNumber);
  assert.equal(new Set(numbers).size, numbers.length);
  assert.equal(await api.prisma.guardian.count({ where: { phone: "+251911000001" } }), 1, "siblings share one guardian");
});

test("archiving a student hides them everywhere, keeps the records, and can be undone", async () => {
  await s.admin.ok("DELETE", `/portal/students/${studentId}`);
  assert.ok(!(await names(two)).includes("Amina Yusuf"));
  await pupil.no(401, "GET", "/portal/data");
  const archived = await s.admin.ok("GET", "/portal/students?archived=true");
  assert.ok(archived.some((x: any) => x.id === studentId));
  assert.equal((await s.admin.ok("GET", `/portal/students/${studentId}/record`)).terms[0].attendance.total, 2);
  const back = await s.admin.ok("POST", `/portal/students/${studentId}/restore`);
  assert.equal(back.className, "Grade 1 - B");
  assert.ok((await names(two)).includes("Amina Yusuf"));
});

test("teachers: duplicate National ID or username refused; edits reach other screens", async () => {
  const t = newTeacher({ fullName: "Unique", username: "unique.one" });
  await s.admin.ok("POST", "/portal/teachers", t);
  await s.admin.no(409, "POST", "/portal/teachers", { ...t, username: "different" });
  await s.admin.no(409, "POST", "/portal/teachers", newTeacher({ username: "unique.one" }));
  await s.admin.no(400, "POST", "/portal/teachers", newTeacher({ email: "not-an-email" }));
  await s.admin.no(400, "POST", "/portal/teachers", newTeacher({ nationalId: "" }));
  await s.admin.ok("PUT", `/portal/teachers/${s.t2.teacher.id}`, { ...newTeacher(), fullName: "Teacher Two Renamed" });
  assert.equal((await two.data()).teachers[0].fullName, "Teacher Two Renamed");
  assert.ok((await s.admin.data()).courses.some((c: any) => c.teacherName === "Teacher Two Renamed"));
});

test("archiving a teacher frees their courses and students and keeps the grades", async () => {
  const r = await s.admin.ok("DELETE", `/portal/teachers/${s.t1.teacher.id}`);
  assert.equal(r.unassignedCourses, 1);
  const course = (await s.admin.data()).courses.find((c: any) => c.id === tajweedA.id);
  assert.equal(course.teacherId, null);
  assert.equal((await s.admin.ok("GET", `/portal/grades?courseId=${tajweedA.id}`)).length, 1);
  await s.admin.no(400, "PUT", `/portal/courses/${tajweedA.id}`, { name: "Tajweed", classId: s.a.id, teacherId: s.t1.teacher.id });
  await s.admin.ok("POST", `/portal/teachers/${s.t1.teacher.id}/restore`);
});

test("a restarted server still has everything", async () => {
  const before = await s.admin.data();
  await api.prisma.$disconnect();
  await api.prisma.$connect();
  const fresh = await (await api.signIn("admin", PASSWORD)).data();
  assert.deepEqual(fresh.students, before.students);
  assert.deepEqual(fresh.courses, before.courses);
});
