import { AssessmentType, Prisma, StudentAttendanceStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../shared/errors/AppError";
import { Ctx, Tx, dayOf, lock, num, openTerm, optText, parse, pastDay, prisma, route, toDate } from "./common";

export const STATUS = { Present: "PRESENT", Absent: "ABSENT", Permission: "EXCUSED" } as const;
export type StatusLabel = keyof typeof STATUS;
export const statusSchema = z.enum(["Present", "Absent", "Permission"]);
export const labelOf = (status: string): StatusLabel =>
  status === "ABSENT" ? "Absent" : ["EXCUSED", "ON_LEAVE"].includes(status) ? "Permission" : "Present";

const SLOTS = {
  quiz1: { title: "Quiz 1", type: "QUIZ", max: 15 },
  quiz2: { title: "Quiz 2", type: "QUIZ", max: 15 },
  midExam: { title: "Mid Exam", type: "MID_EXAM", max: 30 },
  finalExam: { title: "Final Exam", type: "FINAL_EXAM", max: 40 },
} satisfies Record<string, { title: string; type: AssessmentType; max: number }>;
type Slot = keyof typeof SLOTS;
const slotNames = Object.keys(SLOTS) as Slot[];

/** Loads a course the caller may record marks and attendance for. */
async function courseForWriting(tx: Tx, ctx: Ctx, courseId: string) {
  const course = await tx.teacherAssignment.findFirst({
    where: { id: courseId, classroom: { branchId: ctx.branchId }, ...(ctx.role === "teacher" && { teacherId: ctx.profileId }) },
  });
  if (!course) throw AppError.notFound("Course not found, or it is not assigned to you.");
  await openTerm(tx, ctx, course.academicTermId);
  await lock(tx, `course:${course.id}`);
  return course;
}

async function enrollmentsFor(tx: Tx, course: { classroomId: string; academicTermId: string }, studentIds: string[]) {
  if (new Set(studentIds).size !== studentIds.length) throw AppError.badRequest("The same student appears twice.");
  const rows = await tx.studentEnrollment.findMany({
    where: { studentId: { in: studentIds }, classroomId: course.classroomId, academicTermId: course.academicTermId, isActive: true },
    select: { id: true, studentId: true },
  });
  if (rows.length !== studentIds.length) {
    throw AppError.conflict("The class list has changed since you opened this page. Reload and try again.");
  }
  return new Map(rows.map((r) => [r.studentId, r.id]));
}

export async function gradeRows(where: { enrollment?: Prisma.StudentEnrollmentWhereInput; course?: Prisma.TeacherAssignmentWhereInput }) {
  const [results, comments] = await Promise.all([
    prisma.assessmentResult.findMany({
      where: { enrollment: where.enrollment, assessment: { slot: { not: null }, teacherAssignment: where.course } },
      include: {
        enrollment: { select: { studentId: true } },
        assessment: { select: { slot: true, teacherAssignment: { select: { id: true, academicTermId: true, subject: { select: { name: true } } } } } },
      },
    }),
    prisma.gradeComment.findMany({
      where: { enrollment: where.enrollment, teacherAssignment: where.course },
      include: {
        enrollment: { select: { studentId: true } },
        teacherAssignment: { select: { id: true, academicTermId: true, subject: { select: { name: true } } } },
      },
    }),
  ]);
  type Row = {
    studentId: string; courseId: string; courseName: string; termId: string; comment: string; total: number; complete: boolean;
    scores: Record<Slot, number | null>;
  };
  const rows = new Map<string, Row>();
  const rowFor = (studentId: string, course: { id: string; academicTermId: string; subject: { name: string } }) => {
    const key = `${studentId}|${course.id}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        studentId, courseId: course.id, courseName: course.subject.name, termId: course.academicTermId, comment: "", total: 0, complete: false,
        scores: { quiz1: null, quiz2: null, midExam: null, finalExam: null },
      };
      rows.set(key, row);
    }
    return row;
  };
  for (const r of results) rowFor(r.enrollment.studentId, r.assessment.teacherAssignment).scores[r.assessment.slot as Slot] = num(r.marksObtained);
  for (const c of comments) rowFor(c.enrollment.studentId, c.teacherAssignment).comment = c.comment;
  for (const row of rows.values()) {
    row.total = Math.round(slotNames.reduce((a, s) => a + (row.scores[s] ?? 0), 0) * 100) / 100;
    row.complete = slotNames.every((s) => row.scores[s] !== null);
  }
  return [...rows.values()];
}

const router = Router();

router.get(
  "/attendance",
  route(["admin", "teacher"], async (ctx, req) => {
    const query = parse(z.object({ courseId: z.string().min(1), date: pastDay }), req.query);
    const course = await prisma.teacherAssignment.findFirst({
      where: { id: query.courseId, classroom: { branchId: ctx.branchId }, ...(ctx.role === "teacher" && { teacherId: ctx.profileId }) },
    });
    if (!course) throw AppError.notFound("Course not found, or it is not assigned to you.");
    const session = await prisma.studentAttendanceSession.findUnique({
      where: { teacherAssignmentId_sessionDate: { teacherAssignmentId: course.id, sessionDate: toDate(query.date) } },
      include: { records: { include: { enrollment: { select: { studentId: true } } } } },
    });
    return {
      saved: Boolean(session),
      records: (session?.records ?? []).map((r) => ({ studentId: r.enrollment.studentId, status: labelOf(r.status) })),
    };
  }),
);

router.put(
  "/attendance",
  route(["admin", "teacher"], async (ctx, req) => {
    const input = parse(
      z.object({
        courseId: z.string().min(1),
        date: pastDay,
        records: z.array(z.object({ studentId: z.string().min(1), status: statusSchema })).min(1, "is empty").max(500),
      }),
      req.body,
    );
    await prisma.$transaction(async (tx) => {
      const course = await courseForWriting(tx, ctx, input.courseId);
      const enrollments = await enrollmentsFor(tx, course, input.records.map((r) => r.studentId));
      const sessionDate = toDate(input.date);
      const session = await tx.studentAttendanceSession.upsert({
        where: { teacherAssignmentId_sessionDate: { teacherAssignmentId: course.id, sessionDate } },
        create: { teacherAssignmentId: course.id, classroomId: course.classroomId, academicTermId: course.academicTermId, sessionDate },
        update: {},
      });
      if (session.isLocked) throw AppError.conflict("This attendance register is locked.");
      const ids = [...enrollments.values()];
      await tx.studentAttendanceRecord.deleteMany({ where: { attendanceSessionId: session.id, enrollmentId: { in: ids } } });
      await tx.studentAttendanceRecord.createMany({
        data: input.records.map((r) => ({
          attendanceSessionId: session.id,
          enrollmentId: enrollments.get(r.studentId)!,
          status: STATUS[r.status] as StudentAttendanceStatus,
        })),
      });
    });
    return { saved: input.records.length };
  }),
);

const score = (max: number) =>
  z.number({ error: "must be a number" }).min(0, "cannot be negative").max(max, `cannot be more than ${max}`).multipleOf(0.01, "can have at most 2 decimal places").nullable();

router.get(
  "/grades",
  route(["admin", "teacher"], async (ctx, req) => {
    const { courseId } = parse(z.object({ courseId: z.string().min(1) }), req.query);
    return gradeRows({
      course: { id: courseId, classroom: { branchId: ctx.branchId }, ...(ctx.role === "teacher" && { teacherId: ctx.profileId }) },
    });
  }),
);

router.put(
  "/grades",
  route(["admin", "teacher"], async (ctx, req) => {
    const input = parse(
      z.object({
        courseId: z.string().min(1),
        records: z
          .array(
            z.object({
              studentId: z.string().min(1),
              quiz1: score(SLOTS.quiz1.max),
              quiz2: score(SLOTS.quiz2.max),
              midExam: score(SLOTS.midExam.max),
              finalExam: score(SLOTS.finalExam.max),
              comment: optText(500),
            }),
          )
          .min(1, "is empty")
          .max(500),
      }),
      req.body,
    );
    await prisma.$transaction(async (tx) => {
      const course = await courseForWriting(tx, ctx, input.courseId);
      const enrollments = await enrollmentsFor(tx, course, input.records.map((r) => r.studentId));
      const enrollmentIds = [...enrollments.values()];
      for (const slot of slotNames) {
        const { title, type, max } = SLOTS[slot];
        const marks = input.records.filter((r) => r[slot] !== null);
        const where = { teacherAssignmentId_slot: { teacherAssignmentId: course.id, slot } };
        const existing = await tx.assessment.findUnique({ where });
        if (!existing && marks.length === 0) continue;
        const assessment =
          existing ??
          (await tx.assessment.create({
            data: {
              teacherAssignmentId: course.id, classroomId: course.classroomId, academicTermId: course.academicTermId,
              slot, title, type, totalMarks: max, weight: max, assessmentDate: new Date(), isPublished: true, publishedAt: new Date(),
            },
          }));
        await tx.assessmentResult.deleteMany({ where: { assessmentId: assessment.id, enrollmentId: { in: enrollmentIds } } });
        await tx.assessmentResult.createMany({
          data: marks.map((r) => ({
            assessmentId: assessment.id,
            enrollmentId: enrollments.get(r.studentId)!,
            marksObtained: r[slot]!,
            percentage: Math.round((r[slot]! / max) * 10000) / 100,
          })),
        });
      }
      await tx.gradeComment.deleteMany({ where: { teacherAssignmentId: course.id, enrollmentId: { in: enrollmentIds } } });
      await tx.gradeComment.createMany({
        data: input.records
          .filter((r) => r.comment)
          .map((r) => ({ teacherAssignmentId: course.id, enrollmentId: enrollments.get(r.studentId)!, comment: r.comment! })),
      });
    });
    return gradeRows({ course: { id: input.courseId } });
  }),
);

/** The signed-in student's own register. */
export async function ownAttendance(ctx: Ctx) {
  const rows = await prisma.studentAttendanceRecord.findMany({
    where: { enrollment: { studentId: ctx.profileId } },
    include: { attendanceSession: { include: { teacherAssignment: { select: { subject: { select: { name: true } } } } } } },
    orderBy: { attendanceSession: { sessionDate: "desc" } },
  });
  return rows.map((r) => ({
    id: r.id,
    date: dayOf(r.attendanceSession.sessionDate),
    termId: r.attendanceSession.academicTermId,
    courseName: r.attendanceSession.teacherAssignment?.subject.name ?? "Whole class",
    status: labelOf(r.status),
  }));
}

export default router;
