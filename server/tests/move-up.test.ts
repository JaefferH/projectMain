import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Api, newStudent, school, startApi } from "./helpers";

let api: Api;
let s: Awaited<ReturnType<typeof school>>;
const cls: Record<string, any> = {};
const pupil: Record<string, any> = {};
let termId: string;

const load = async () => {
  const d = await s.admin.data();
  for (const c of d.classes) cls[c.name] = c;
  return d;
};
const where = async () => Object.fromEntries((await load()).students.map((x: any) => [x.fullName, x.className]));
const move = (from: string, to: string, names: string[]) => ({ fromClassId: cls[from].id, toClassId: cls[to].id, studentIds: names.map((n) => pupil[n].student.id) });
const body = (...moves: object[]) => ({ termId, moves });

before(async () => {
  api = await startApi("moveup");
  s = await school(api);
  await s.admin.ok("POST", "/portal/classes", { grade: "Grade 2", section: "A", capacity: 2 });
  await s.admin.ok("POST", "/portal/classes", { grade: "Grade 3", section: "A" });
  await load();
  for (const [name, c] of [["Ali", "Grade 1 - A"], ["Badr", "Grade 1 - A"], ["Repeater", "Grade 1 - A"], ["Dawud", "Grade 2 - A"], ["Emir", "Grade 2 - A"]]) {
    pupil[name] = await s.admin.ok("POST", "/portal/students", newStudent(cls[c].id, { fullName: name, leadTeacherId: s.t1.teacher.id }));
  }
  const course = await s.admin.ok("POST", "/portal/courses", { name: "Tajweed", classId: cls["Grade 1 - A"].id, teacherId: s.t1.teacher.id });
  await s.admin.ok("POST", "/portal/courses", { name: "Fiqh", classId: cls["Grade 2 - A"].id, teacherId: s.t2.teacher.id });
  await s.admin.ok("PUT", "/portal/grades", { courseId: course.id, records: [{ studentId: pupil.Ali.student.id, quiz1: 10, quiz2: 10, midExam: 20, finalExam: 30 }] });
  await s.admin.ok("POST", "/portal/payments", { studentId: pupil.Ali.student.id, amount: 400, method: "CASH", date: "2026-10-01" });
});
after(() => api.stop());

test("classes with grades this term can't be moved, so old marks stay with the old class", async () => {
  termId = s.terms[0].id;
  assert.match(await s.admin.no(409, "POST", "/portal/classes/move-up", body(move("Grade 1 - A", "Grade 3 - A", ["Ali", "Badr"]))), /already has grades/);
  assert.equal((await where()).Badr, "Grade 1 - A");
});

test("a new year: every class moves up at once, and a repeating student stays", async () => {
  const years = await s.admin.ok("POST", "/portal/years", { name: "2027/2028", startDate: "2027-09-01", endDate: "2028-07-01" });
  const yearId = years.find((y: any) => y.name === "2027/2028").id;
  const withTerm = await s.admin.ok("POST", "/portal/terms", { yearId, name: "Semester 1", type: "SEMESTER_1", startDate: "2027-09-01", endDate: "2028-01-31" });
  const oldClass = move("Grade 1 - A", "Grade 2 - A", ["Badr"]);
  termId = withTerm.find((y: any) => y.id === yearId).terms[0].id;
  await s.admin.ok("POST", `/portal/terms/${s.terms[0].id}/close`, { nextTermId: termId });
  const d = await load();
  assert.ok(d.students.every((x: any) => x.lastYearClassName === x.className));

  await s.admin.no(409, "POST", "/portal/classes/move-up", { termId: s.terms[0].id, moves: [oldClass] });
  await s.admin.no(409, "POST", "/portal/classes/move-up", body(oldClass));
  // Grade 2 has room for 2 and is full, so Grade 1 fits only because Grade 2 leaves at the same moment.
  const one = move("Grade 1 - A", "Grade 2 - A", ["Ali", "Badr"]);
  assert.match(await s.admin.no(409, "POST", "/portal/classes/move-up", body(one)), /room for 2 students, but would have 4/);
  const all = body(one, move("Grade 2 - A", "Grade 3 - A", ["Dawud", "Emir"]));
  assert.deepEqual(await s.admin.ok("POST", "/portal/classes/move-up", all), { students: 4, classes: 2 });
  assert.deepEqual(await where(), { Ali: "Grade 2 - A", Badr: "Grade 2 - A", Dawud: "Grade 3 - A", Emir: "Grade 3 - A", Repeater: "Grade 1 - A" });

  // Pressing twice, or a second administrator with an old page, changes nothing.
  assert.match(await s.admin.no(409, "POST", "/portal/classes/move-up", all), /have changed/);
  assert.equal((await where()).Ali, "Grade 2 - A");
});

test("the same student and sign-in: new courses, same fee and teacher, old term untouched", async () => {
  const ali = await api.signIn(pupil.Ali.credentials.username, pupil.Ali.credentials.password);
  const d = await ali.data();
  assert.deepEqual(d.courses.map((c: any) => c.name), ["Fiqh"]);
  assert.deepEqual([d.students[0].id, d.students[0].lastYearClassName, d.students[0].leadTeacherName], [pupil.Ali.student.id, "Grade 1 - A", "Teacher One"]);
  assert.deepEqual(d.students[0].fees, { totalFee: 1000, amountPaid: 0, previousBalance: 600, balance: 1600 });
  const { terms } = await ali.ok("GET", `/portal/students/${pupil.Ali.student.id}/record`);
  assert.deepEqual(terms.map((t: any) => [t.className, t.closed, t.grades.map((g: any) => g.total), t.fees.paid]), [["Grade 2 - A", false, [], 0], ["Grade 1 - A", true, [70], 400]]);
  const two = await api.signIn(s.t2.credentials.username, s.t2.credentials.password);
  assert.deepEqual((await two.data()).students.map((x: any) => x.fullName).sort(), ["Ali", "Badr"]);
});

test("1,000 students in 20 classes move in one request", async () => {
  const { organizationId, branchId } = await api.prisma.user.findFirstOrThrow({ where: { username: "admin" } });
  const { academicYearId } = await api.prisma.academicTerm.findUniqueOrThrow({ where: { id: termId } });
  const n = Array.from({ length: 1000 }, (_, i) => i);
  const c = Array.from({ length: 21 }, (_, i) => ({ id: `big-c${i}`, branchId: branchId!, academicYearId, name: `Level ${i + 1}`, capacity: 50 }));
  await api.prisma.classroom.createMany({ data: c });
  await api.prisma.user.createMany({ data: n.map((i) => ({ id: `big-u${i}`, organizationId, branchId, username: `big${i}`, passwordHash: "x" })) });
  await api.prisma.userProfile.createMany({ data: n.map((i) => ({ id: `big-p${i}`, userId: `big-u${i}`, branchId: branchId!, fullName: `Big ${i}`, fathersName: "F" })) });
  await api.prisma.studentEnrollment.createMany({ data: n.map((i) => ({ studentId: `big-p${i}`, academicTermId: termId, classroomId: c[Math.floor(i / 50)].id })) });
  const moves = c.slice(0, 20).map((from, k) => ({ fromClassId: from.id, toClassId: c[k + 1].id, studentIds: n.slice(k * 50, k * 50 + 50).map((i) => `big-p${i}`) }));
  const started = Date.now();
  assert.deepEqual(await s.admin.ok("POST", "/portal/classes/move-up", body(...moves)), { students: 1000, classes: 20 });
  assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
  console.log(`moved 1,000 students in ${Date.now() - started} ms`);
  const counts = await api.prisma.studentEnrollment.groupBy({ by: ["classroomId"], where: { classroomId: { startsWith: "big-c" } }, _count: true });
  assert.deepEqual(new Map(counts.map((x) => [x.classroomId, x._count])), new Map(c.slice(1).map((x) => [x.id, 50])));
});
