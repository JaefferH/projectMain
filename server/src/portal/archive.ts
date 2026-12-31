import { Router } from "express";
import { z } from "zod";
import { AppError } from "../shared/errors/AppError";
import { Ctx, dayOf, id, num, parse, prisma, route, sum } from "./common";
import { gradeRows, labelOf } from "./records";

/** Read-only pages for a term that has been closed. Nothing here writes. */

const COMMENTS_PER_PAGE = 2000;
const round = (n: number) => Math.round(n * 100) / 100;

async function closedTerm(ctx: Ctx, termId: string) {
  const term = await prisma.academicTerm.findFirst({
    where: { id: termId, academicYear: { branchId: ctx.branchId } },
    include: { academicYear: { select: { name: true } } },
  });
  if (!term) throw AppError.notFound("Term not found.");
  if (!term.closedAt) throw AppError.conflict(`${term.name} is still open. It appears here once it is closed.`);
  return { ...term, closedAt: term.closedAt };
}

const router = Router();

/**
 * The whole term in one answer. Attendance is counted by the database, because a term can hold
 * hundreds of thousands of marks. Teacher comments are read separately to keep this answer small.
 */
router.get(
  "/terms/:id/archive",
  route(["admin"], async (ctx, req) => {
    const term = await closedTerm(ctx, id(req));
    const inTerm = { academicTermId: term.id };
    const [enrollments, courses, homerooms, grades, attendance, invoices] = await Promise.all([
      prisma.studentEnrollment.findMany({
        where: inTerm,
        select: {
          id: true, isActive: true, classroomId: true,
          classroom: { select: { name: true } },
          student: { select: { id: true, fullName: true, fathersName: true, registrationNumber: true, gender: true } },
        },
      }),
      prisma.teacherAssignment.findMany({
        where: inTerm,
        select: { id: true, classroomId: true, classroom: { select: { name: true } }, subject: { select: { name: true } }, teacher: { select: { fullName: true } } },
        orderBy: { subject: { name: "asc" } },
      }),
      prisma.homeroomTeacher.findMany({ where: { ...inTerm, isActive: true }, select: { classroomId: true, teacher: { select: { fullName: true } } } }),
      gradeRows({ enrollment: inTerm }),
      prisma.studentAttendanceRecord.groupBy({ by: ["enrollmentId", "status"], where: { enrollment: inTerm }, _count: true }),
      prisma.studentInvoice.findMany({
        where: { enrollment: inTerm, status: { not: "CANCELLED" } },
        select: {
          enrollmentId: true, totalAmount: true,
          payments: { select: { receiptNumber: true, amount: true, paymentMethod: true, paymentDate: true }, orderBy: { paymentDate: "asc" } },
        },
      }),
    ]);

    const group = <T,>(rows: T[], key: (row: T) => string) => {
      const map = new Map<string, T[]>();
      for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
      return map;
    };
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const coursesByClass = group(courses, (c) => c.classroomId);
    const gradesByStudent = group(grades, (g) => g.studentId);
    const marksByEnrollment = group(attendance, (a) => a.enrollmentId);
    const invoicesByEnrollment = group(invoices, (i) => i.enrollmentId);

    const students = enrollments.map((e) => {
      const rows = gradesByStudent.get(e.student.id) ?? [];
      // A student who changed class can have the same subject twice. It counts once: the finished one, or else the last class's.
      const bySubject = new Map<string, (typeof rows)[number]>();
      const weight = (g: (typeof rows)[number]) => (g.complete ? 2 : 0) + (courseById.get(g.courseId)?.classroomId === e.classroomId ? 1 : 0);
      for (const g of rows) {
        const other = bySubject.get(g.courseName);
        if (!other || weight(g) > weight(other)) bySubject.set(g.courseName, g);
      }
      const counted = [...bySubject.values()];
      const finished = counted.filter((g) => g.complete);
      const expected = (coursesByClass.get(e.classroomId) ?? []).map((c) => c.subject.name);
      const marks = marksByEnrollment.get(e.id) ?? [];
      const days = (label: string) => marks.filter((m) => labelOf(m.status) === label).reduce((a, m) => a + m._count, 0);
      const bills = invoicesByEnrollment.get(e.id) ?? [];
      const total = sum(bills.map((i) => i.totalAmount));
      const paid = sum(bills.flatMap((i) => i.payments.map((p) => p.amount)));
      return {
        id: e.student.id,
        registrationNumber: e.student.registrationNumber ?? "",
        fullName: e.student.fullName,
        fathersName: e.student.fathersName,
        gender: e.student.gender,
        classId: e.classroomId,
        className: e.classroom.name,
        left: !e.isActive,
        average: finished.length ? round(finished.reduce((a, g) => a + g.total, 0) / finished.length) : null,
        marks: !counted.length ? "none" : counted.every((g) => g.complete) && expected.every((name) => bySubject.has(name)) ? "complete" : "incomplete",
        results: rows.map((g) => ({ courseId: g.courseId, scores: [g.scores.quiz1, g.scores.quiz2, g.scores.midExam, g.scores.finalExam], total: g.total, complete: g.complete, counted: bySubject.get(g.courseName) === g })),
        attendance: { present: days("Present"), absent: days("Absent"), permission: days("Permission"), total: marks.reduce((a, m) => a + m._count, 0) },
        fees: {
          total, paid, balance: round(total - paid),
          payments: bills.flatMap((i) => i.payments.map((p) => ({ receiptNumber: p.receiptNumber, amount: num(p.amount), method: p.paymentMethod, date: dayOf(p.paymentDate) }))),
        },
      };
    });
    students.sort((a, b) => a.className.localeCompare(b.className, "en", { numeric: true }) || a.fullName.localeCompare(b.fullName));

    const homeroomOf = new Map(homerooms.map((h) => [h.classroomId, h.teacher.fullName]));
    const classNames = new Map([...enrollments, ...courses].map((r) => [r.classroomId, r.classroom.name]));
    return {
      term: { id: term.id, name: term.name, yearName: term.academicYear.name, startDate: dayOf(term.startDate), endDate: dayOf(term.endDate), closedAt: dayOf(term.closedAt) },
      classes: [...classNames]
        .map(([classId, name]) => ({ id: classId, name, homeroomTeacherName: homeroomOf.get(classId) ?? null }))
        .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
      courses: courses.map((c) => ({ id: c.id, name: c.subject.name, classId: c.classroomId, className: c.classroom.name, teacherName: c.teacher?.fullName ?? null })),
      students,
    };
  }),
);

/** Teacher comments for the Excel file, a page at a time so a long term still fits in one answer. */
router.get(
  "/terms/:id/archive/comments",
  route(["admin"], async (ctx, req) => {
    const { page } = parse(z.object({ page: z.coerce.number().int().min(0).max(10_000).default(0) }), req.query);
    const term = await closedTerm(ctx, id(req));
    const rows = await prisma.gradeComment.findMany({
      where: { enrollment: { academicTermId: term.id } },
      select: { comment: true, teacherAssignmentId: true, enrollment: { select: { studentId: true } } },
      orderBy: { id: "asc" },
      skip: page * COMMENTS_PER_PAGE,
      take: COMMENTS_PER_PAGE,
    });
    return {
      comments: rows.map((r) => ({ studentId: r.enrollment.studentId, courseId: r.teacherAssignmentId, comment: r.comment })),
      more: rows.length === COMMENTS_PER_PAGE,
    };
  }),
);

export default router;
