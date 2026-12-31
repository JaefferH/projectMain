import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Api, Client, PASSWORD, newStudent, newTeacher, school, startApi } from "./helpers";

let api: Api;
let s: Awaited<ReturnType<typeof school>>;
let teacher: Client;
let student: Client;
let other: { id: string };
let courseB: { id: string };

before(async () => {
  api = await startApi("access");
  s = await school(api);
  const course = await s.admin.ok("POST", "/portal/courses", { name: "Tajweed", classId: s.a.id, teacherId: s.t1.teacher.id });
  courseB = await s.admin.ok("POST", "/portal/courses", { name: "Fiqh", classId: s.b.id, teacherId: s.t2.teacher.id });
  const mine = await s.admin.ok("POST", "/portal/students", newStudent(s.a.id));
  other = (await s.admin.ok("POST", "/portal/students", newStudent(s.b.id, { fullName: "Other Child" }))).student;
  teacher = await api.signIn(s.t1.credentials.username, s.t1.credentials.password);
  student = await api.signIn(mine.credentials.username, mine.credentials.password);
  assert.ok(course.id);
});
after(() => api.stop());

test("passwords are stored hashed and never returned", async () => {
  for (const u of await api.prisma.user.findMany()) assert.match(u.passwordHash, /^\$2[aby]\$1\d\$/);
  for (const c of [s.admin, teacher, student]) assert.doesNotMatch(JSON.stringify((await c.get("/portal/data")).body), /password|\$2[aby]\$/i);
});

test("the session cookie is hidden from scripts and the token is stored hashed", async () => {
  const c = new api.Client();
  const r = await c.call("POST", "/auth/login", { username: "admin", password: PASSWORD });
  const set = r.headers.get("set-cookie")!;
  assert.match(set, /HttpOnly/i);
  assert.match(set, /SameSite=Lax/i);
  const token = set.split(";")[0].split("=")[1];
  assert.equal(await api.prisma.userSession.count({ where: { refreshToken: token } }), 0);
});

test("wrong credentials are refused, without saying which part was wrong", async () => {
  const c = new api.Client();
  const a = await c.no(401, "POST", "/auth/login", { username: "admin", password: "nope" });
  const b = await c.no(401, "POST", "/auth/login", { username: "nobody-here", password: "nope" });
  assert.equal(a, b);
  for (const [username, password] of [["admin", "admin123"], ["admin", "Admin@123"], ["teacher", "teacher123"], ["student", "student123"]]) {
    await c.no(401, "POST", "/auth/login", { username, password });
  }
});

test("repeated wrong passwords are blocked, even with the right one", async () => {
  const c = new api.Client();
  for (let i = 0; i < 5; i++) await c.no(401, "POST", "/auth/login", { username: "tch-002", password: "wrong" });
  await c.no(429, "POST", "/auth/login", { username: "tch-002", password: s.t2.credentials.password });
  await api.prisma.loginThrottle.deleteMany();
});

test("a temporary password opens nothing until it is replaced", async () => {
  const made = await s.admin.ok("POST", "/portal/teachers", newTeacher());
  const c = new api.Client();
  const me = await c.ok("POST", "/auth/login", made.credentials);
  assert.equal(me.mustChangePassword, true);
  await c.no(403, "GET", "/portal/data");
  await c.no(400, "POST", "/auth/change-password", { currentPassword: made.credentials.password, newPassword: "short" });
  await c.no(400, "POST", "/auth/change-password", { currentPassword: "wrong", newPassword: PASSWORD });
  await c.ok("POST", "/auth/change-password", { currentPassword: made.credentials.password, newPassword: PASSWORD });
  await c.data();
  await new api.Client().no(401, "POST", "/auth/login", made.credentials);
});

test("signing out ends the session on the server", async () => {
  const c = await api.signIn("admin", PASSWORD);
  const { cookie } = c;
  await c.ok("POST", "/auth/logout");
  c.cookie = cookie;
  await c.no(401, "GET", "/portal/data");
});

test("nothing is readable or writable without signing in", async () => {
  const c = new api.Client();
  for (const path of ["/portal/data", "/portal/students", "/portal/ledger", "/users", "/students", "/teachers", "/finance", "/auth/me"]) {
    const { status, body } = await c.get(path);
    assert.ok([401, 404].includes(status), `${path} -> ${status}`);
    assert.equal(body.data, undefined);
  }
  await c.no(401, "POST", "/portal/students", newStudent(s.a.id));
  c.cookie = "portal_session=forged";
  await c.no(401, "GET", "/portal/data");
});

test("requests forged from another site are refused", async () => {
  const r = await s.admin.call("POST", "/portal/classes", { grade: "Forged" }, { "X-Requested-With": "" });
  assert.equal(r.status, 403);
});

const adminOnly: [string, string, object?][] = [
  ["GET", "/portal/students"], ["GET", "/portal/teachers"], ["GET", "/portal/ledger"], ["GET", "/portal/staff-attendance?date=2026-10-01"],
  ["GET", "/portal/telegram/status"], ["POST", "/portal/students", {}], ["POST", "/portal/teachers", {}], ["POST", "/portal/admins", {}],
  ["POST", "/portal/years", {}], ["POST", "/portal/terms", {}], ["POST", "/portal/classes", {}], ["POST", "/portal/courses", {}],
  ["POST", "/portal/payments", {}], ["POST", "/portal/ledger", {}], ["POST", "/portal/announcements", {}], ["POST", "/portal/telegram/broadcast", {}],
  ["PUT", "/portal/staff-attendance", {}], ["PUT", "/portal/students/x", {}], ["DELETE", "/portal/students/x"], ["DELETE", "/portal/teachers/x"],
  ["DELETE", "/portal/admins/x"], ["DELETE", "/portal/courses/x"], ["DELETE", "/portal/classes/x"], ["DELETE", "/portal/payments/x"],
  ["POST", "/portal/accounts/x/reset-password"], ["POST", "/portal/terms/x/close", {}], ["GET", "/portal/terms/x/archive"], ["GET", "/portal/terms/x/archive/comments"], ["POST", "/portal/classes/move-up", {}], ["POST", "/portal/teachers/x/salaries", {}],
  ["GET", "/users"], ["GET", "/enrollments"], ["GET", "/payments"], ["GET", "/salary-payments"], ["GET", "/dashboard"],
];
test("teachers and students are refused every administrator endpoint by the server", async () => {
  for (const c of [teacher, student]) for (const [method, path, body] of adminOnly) await c.no(403, method, path, body);
});

test("a teacher can't read or change records of a class they don't teach", async () => {
  await teacher.no(404, "GET", `/portal/students/${other.id}/record`);
  await teacher.no(404, "GET", `/portal/attendance?courseId=${courseB.id}&date=2026-10-01`);
  await teacher.no(404, "PUT", "/portal/attendance", { courseId: courseB.id, date: "2026-10-01", records: [{ studentId: other.id, status: "Absent" }] });
  await teacher.no(404, "PUT", "/portal/grades", {
    courseId: courseB.id, records: [{ studentId: other.id, quiz1: 1, quiz2: null, midExam: null, finalExam: null }],
  });
  await teacher.no(404, "PATCH", `/portal/courses/${courseB.id}/schedule`, { schedule: "Mon", room: "1" });
  assert.deepEqual(await teacher.ok("GET", `/portal/grades?courseId=${courseB.id}`), []);
  const own = (await teacher.data()).courses[0];
  await teacher.no(409, "PUT", "/portal/attendance", { courseId: own.id, date: "2026-10-01", records: [{ studentId: other.id, status: "Absent" }] });
});

test("teachers see no finances and no colleagues' private details", async () => {
  const d = await teacher.data();
  assert.equal(d.students.length, 1);
  assert.equal(d.students[0].fees, null);
  assert.equal(d.teachers.length, 1);
  assert.equal(d.teachers[0].id, s.t1.teacher.id);
  assert.equal(d.overview, null);
  assert.deepEqual(d.admins, []);
  const record = await teacher.ok("GET", `/portal/students/${d.students[0].id}/record`);
  assert.equal(record.terms[0].fees, null);
});

test("a student sees only their own record", async () => {
  const d = await student.data();
  assert.deepEqual(d.students.map((x: any) => x.fullName), ["Amina Yusuf"]);
  assert.deepEqual(d.teachers, []);
  await student.no(404, "GET", `/portal/students/${other.id}/record`);
  await student.no(403, "PUT", "/portal/grades", {});
  await student.no(403, "PUT", "/portal/attendance", {});
  await student.no(403, "PATCH", "/auth/profile", { fullName: "Changed", username: "changed" });
  await student.ok("GET", `/portal/students/${d.students[0].id}/record`);
});

test("removing an account signs it out at once", async () => {
  const made = await s.admin.ok("POST", "/portal/teachers", newTeacher());
  const c = await api.signIn(made.credentials.username, made.credentials.password);
  await c.data();
  await s.admin.ok("DELETE", `/portal/teachers/${made.teacher.id}`);
  await c.no(401, "GET", "/portal/data");
  await new api.Client().no(401, "POST", "/auth/login", { username: made.credentials.username, password: PASSWORD });
});

test("an admin password reset signs the person out and issues a new temporary password", async () => {
  const made = await s.admin.ok("POST", "/portal/teachers", newTeacher());
  const c = await api.signIn(made.credentials.username, made.credentials.password);
  const reset = await s.admin.ok("POST", `/portal/accounts/${made.teacher.id}/reset-password`);
  await c.no(401, "GET", "/portal/data");
  await new api.Client().no(401, "POST", "/auth/login", { username: made.credentials.username, password: PASSWORD });
  assert.equal((await new api.Client().ok("POST", "/auth/login", reset)).mustChangePassword, true);
});

test("ordinary admins can't touch a super administrator, and nobody can remove themselves", async () => {
  const made = await s.admin.ok("POST", "/portal/admins", { fullName: "Office Clerk", fathersName: "Hassan", username: "clerk" });
  const clerk = await api.signIn("clerk", made.credentials.password);
  const root = (await clerk.data()).admins.find((a: any) => a.isSuper);
  await clerk.no(403, "DELETE", `/portal/admins/${root.id}`);
  await clerk.no(403, "PUT", `/portal/admins/${root.id}`, { fullName: "X", fathersName: "Y", username: "taken-over" });
  await clerk.no(403, "POST", `/portal/accounts/${root.id}/reset-password`);
  await clerk.no(409, "DELETE", `/portal/admins/${made.admin.id}`);
  await s.admin.no(409, "DELETE", `/portal/admins/${root.id}`);
  await s.admin.ok("DELETE", `/portal/admins/${made.admin.id}`);
  await clerk.no(401, "GET", "/portal/data");
});

test("the Telegram webhook refuses callers without the secret", async () => {
  await new api.Client().no(403, "POST", "/telegram/webhook", { message: { chat: { id: 1 }, text: "/start" } });
});

test("the older management API is read-only, admin-only and never returns password hashes", async () => {
  const { managementRoutes } = await import("../src/modules/routes");
  const ids: Record<string, string> = {
    id: other.id, studentId: other.id, classroomId: s.a.id, teacherId: s.t1.teacher.id, termId: s.terms[0].id, academicTermId: s.terms[0].id,
    academicYearId: s.yearId, yearId: s.yearId,
  };
  const failures: string[] = [];
  let checked = 0;
  for (const [name, router] of managementRoutes) {
    for (const layer of (router as any).stack) {
      if (!layer.route) continue;
      const path = `/${name}${layer.route.path}`.replace(/:(\w+)/g, (_: string, p: string) => ids[p] ?? "missing").replace(/\/$/, "");
      if (layer.route.methods.get) {
        const r = await s.admin.get(path);
        checked++;
        if (r.status >= 500) failures.push(`${path} ${r.status}`);
        assert.doesNotMatch(JSON.stringify(r.body), /passwordHash|\$2[aby]\$/, path);
        assert.equal((await teacher.get(path)).status, 403, path);
      } else {
        const method = Object.keys(layer.route.methods)[0].toUpperCase();
        await s.admin.no(405, method, path, {});
      }
    }
  }
  assert.ok(checked > 50, `only ${checked} checked`);
  assert.deepEqual(failures, []);
});
