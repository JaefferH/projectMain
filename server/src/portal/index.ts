import { Router } from "express";
import { authenticate, requireOwnPassword } from "../middleware/auth.middleware";
import academics, { listClasses, listCourses, listYears } from "./academics";
import archive from "./archive";
import { Ctx, currentTerm, dayOf, prisma, route } from "./common";
import { ledger, payments } from "./finance";
import { announcements, listAnnouncements, telegram } from "./messages";
import records, { gradeRows, labelOf, ownAttendance } from "./records";
import { accounts, admins, listAdmins, listTeachers, staffAttendance, teachers } from "./staff";
import students, { listStudents } from "./students";

async function attendanceOverview(ctx: Ctx, termId?: string) {
  if (!termId) return { rate: null, total: 0, recent: [] };
  const where = { attendanceSession: { academicTermId: termId, classroom: { branchId: ctx.branchId } } };
  const [groups, recent] = await Promise.all([
    prisma.studentAttendanceRecord.groupBy({ by: ["status"], where, _count: true }),
    prisma.studentAttendanceRecord.findMany({
      where,
      include: {
        enrollment: { select: { student: { select: { fullName: true } } } },
        attendanceSession: { select: { sessionDate: true, teacherAssignment: { select: { subject: { select: { name: true } } } } } },
      },
      orderBy: [{ attendanceSession: { sessionDate: "desc" } }, { createdAt: "desc" }],
      take: 60,
    }),
  ]);
  const total = groups.reduce((a, g) => a + g._count, 0);
  const present = groups.filter((g) => labelOf(g.status) === "Present").reduce((a, g) => a + g._count, 0);
  return {
    rate: total ? Math.round((present / total) * 100) : null,
    total,
    recent: recent.map((r) => ({
      id: r.id,
      studentName: r.enrollment.student.fullName,
      courseName: r.attendanceSession.teacherAssignment?.subject.name ?? "Whole class",
      date: dayOf(r.attendanceSession.sessionDate),
      status: labelOf(r.status),
    })),
  };
}

const router = Router();
router.use(authenticate, requireOwnPassword);

/** Everything the signed-in person's screens need, limited to what their role may see. */
router.get(
  "/data",
  route(["admin", "teacher", "student"], async (ctx) => {
    const term = await currentTerm(prisma, ctx.branchId);
    const base = {
      term: term && { id: term.id, name: term.name, yearId: term.academicYearId, yearName: term.academicYear.name },
      years: [], classes: [], teachers: [], admins: [], grades: [], attendance: [], overview: null,
    };
    const [studentList, courses, notices] = await Promise.all([listStudents(ctx), listCourses(ctx), listAnnouncements(ctx)]);
    const shared = { ...base, students: studentList, courses, announcements: notices };
    if (ctx.role === "admin") {
      const [years, classes, teacherList, adminList, overview] = await Promise.all([
        listYears(ctx), listClasses(ctx), listTeachers(ctx), listAdmins(ctx), attendanceOverview(ctx, term?.id),
      ]);
      return { ...shared, years, classes, teachers: teacherList, admins: adminList, overview };
    }
    if (ctx.role === "teacher") return { ...shared, teachers: await listTeachers(ctx) };
    const [grades, attendance] = await Promise.all([
      gradeRows({ enrollment: { studentId: ctx.profileId, academicTermId: term?.id ?? "" } }),
      ownAttendance(ctx),
    ]);
    return { ...shared, grades, attendance };
  }),
);

router.use("/students", students);
router.use("/teachers", teachers);
router.use("/admins", admins);
router.use("/accounts", accounts);
router.use("/staff-attendance", staffAttendance);
router.use("/ledger", ledger);
router.use("/payments", payments);
router.use("/announcements", announcements);
router.use("/telegram", telegram);
router.use(academics);
router.use(archive);
router.use(records);

export default router;
