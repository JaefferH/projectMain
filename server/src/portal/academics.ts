import { AcademicTermType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../shared/errors/AppError";
import { Ctx, Tx, activeTeacher, currentTerm, day, dayOf, id, lock, openTerm, optId, optText, parse, prisma, route, text, toDate } from "./common";
import { setTuition } from "./tuition";

// ── Reading ──

export async function listYears(ctx: Ctx) {
  const years = await prisma.academicYear.findMany({
    where: { branchId: ctx.branchId },
    include: { terms: { orderBy: { startDate: "asc" } } },
    orderBy: { startDate: "desc" },
  });
  return years.map((y) => ({
    id: y.id,
    name: y.name,
    startDate: dayOf(y.startDate),
    endDate: dayOf(y.endDate),
    terms: y.terms.map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      startDate: dayOf(t.startDate),
      endDate: dayOf(t.endDate),
      isCurrent: t.isCurrent && !t.closedAt,
      closedAt: t.closedAt,
    })),
  }));
}

export async function listClasses(ctx: Ctx) {
  const term = await currentTerm(prisma, ctx.branchId);
  const rows = await prisma.classroom.findMany({
    where: { branchId: ctx.branchId, ...(term && { academicYearId: term.academicYearId }) },
    include: {
      academicYear: { select: { name: true } },
      homeroomTeachers: { where: { academicTermId: term?.id ?? "", isActive: true }, include: { teacher: { select: { id: true, fullName: true } } } },
      _count: {
        select: {
          studentEnrollments: { where: { academicTermId: term?.id ?? "", isActive: true } },
          teacherAssignments: { where: { academicTermId: term?.id ?? "" } },
        },
      },
    },
    orderBy: { name: "asc" },
  });
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    grade: c.gradeLevel ?? c.name,
    section: c.section,
    capacity: c.capacity,
    yearId: c.academicYearId,
    yearName: c.academicYear.name,
    studentCount: c._count.studentEnrollments,
    courseCount: c._count.teacherAssignments,
    homeroomTeacherId: c.homeroomTeachers[0]?.teacher.id ?? null,
    homeroomTeacherName: c.homeroomTeachers[0]?.teacher.fullName ?? null,
  }));
}

export async function listCourses(ctx: Ctx, onlyId?: string) {
  const term = await currentTerm(prisma, ctx.branchId);
  if (!term) return [];
  const rows = await prisma.teacherAssignment.findMany({
    where: {
      academicTermId: term.id,
      classroom: {
        branchId: ctx.branchId,
        ...(ctx.role === "student" && { studentEnrollments: { some: { studentId: ctx.profileId, academicTermId: term.id, isActive: true } } }),
      },
      ...(ctx.role === "teacher" && { teacherId: ctx.profileId }),
      ...(onlyId && { id: onlyId }),
    },
    include: {
      subject: true,
      teacher: { select: { id: true, fullName: true } },
      classroom: {
        select: { id: true, name: true, _count: { select: { studentEnrollments: { where: { academicTermId: term.id, isActive: true } } } } },
      },
    },
    orderBy: [{ subject: { name: "asc" } }, { classroom: { name: "asc" } }],
  });
  return rows.map((c) => ({
    id: c.id,
    code: c.subject.code,
    name: c.subject.name,
    description: c.subject.description,
    classId: c.classroomId,
    className: c.classroom.name,
    teacherId: c.teacherId,
    teacherName: c.teacher?.fullName ?? null,
    termId: term.id,
    termName: term.name,
    schedule: c.schedule,
    room: c.room,
    studentCount: c.classroom._count.studentEnrollments,
  }));
}

const router = Router();

// ── Years and terms ──

const span = { startDate: day, endDate: day };
const ordered = (v: { startDate: string; endDate: string }) => v.startDate < v.endDate;
const orderedMessage = { message: "The end date must be after the start date." };
const yearSchema = z.object({ name: text(60), ...span }).refine(ordered, orderedMessage);
const termSchema = z.object({ yearId: z.string().min(1), name: text(60), type: z.enum(AcademicTermType), ...span }).refine(ordered, orderedMessage);

router.post(
  "/years",
  route(["admin"], async (ctx, req) => {
    const input = parse(yearSchema, req.body);
    await prisma.academicYear.create({
      data: { branchId: ctx.branchId, name: input.name, startDate: toDate(input.startDate), endDate: toDate(input.endDate) },
    });
    return listYears(ctx);
  }, 201),
);

router.put(
  "/years/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(yearSchema, req.body);
    const year = await prisma.academicYear.findFirst({ where: { id: id(req), branchId: ctx.branchId } });
    if (!year) throw AppError.notFound("Academic year not found.");
    await prisma.academicYear.update({
      where: { id: year.id },
      data: { name: input.name, startDate: toDate(input.startDate), endDate: toDate(input.endDate) },
    });
    return listYears(ctx);
  }),
);

async function makeCurrent(tx: Tx, ctx: Ctx, termId: string) {
  const term = await openTerm(tx, ctx, termId);
  await tx.academicTerm.updateMany({ where: { academicYear: { branchId: ctx.branchId }, id: { not: termId } }, data: { isCurrent: false } });
  await tx.academicTerm.update({ where: { id: termId }, data: { isCurrent: true } });
  await tx.academicYear.updateMany({ where: { branchId: ctx.branchId, id: { not: term.academicYearId } }, data: { isCurrent: false } });
  await tx.academicYear.update({ where: { id: term.academicYearId }, data: { isCurrent: true } });
}

router.post(
  "/terms",
  route(["admin"], async (ctx, req) => {
    const input = parse(termSchema, req.body);
    await prisma.$transaction(async (tx) => {
      await lock(tx, `term:${ctx.branchId}`);
      const year = await tx.academicYear.findFirst({ where: { id: input.yearId, branchId: ctx.branchId } });
      if (!year) throw AppError.badRequest("The selected academic year was not found.");
      const term = await tx.academicTerm.create({
        data: { academicYearId: year.id, name: input.name, type: input.type, startDate: toDate(input.startDate), endDate: toDate(input.endDate) },
      });
      if (!(await currentTerm(tx, ctx.branchId))) await makeCurrent(tx, ctx, term.id);
    });
    return listYears(ctx);
  }, 201),
);

router.put(
  "/terms/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(termSchema, req.body);
    await prisma.$transaction(async (tx) => {
      const term = await openTerm(tx, ctx, id(req));
      await tx.academicTerm.update({
        where: { id: term.id },
        data: { name: input.name, type: input.type, startDate: toDate(input.startDate), endDate: toDate(input.endDate) },
      });
    });
    return listYears(ctx);
  }),
);

router.post(
  "/terms/:id/activate",
  route(["admin"], async (ctx, req) => {
    await prisma.$transaction((tx) => makeCurrent(tx, ctx, id(req)));
    return listYears(ctx);
  }),
);

/**
 * Closes the current term. Nothing is deleted: the term becomes read-only history.
 * With a next term, classes, courses, students and fees carry over so teaching can continue at once.
 */
router.post(
  "/terms/:id/close",
  route(["admin"], async (ctx, req) => {
    const { nextTermId } = parse(z.object({ nextTermId: optId }), req.body);
    return prisma.$transaction(
      async (tx) => {
        const term = await openTerm(tx, ctx, id(req));
        if (!term.isCurrent) throw AppError.conflict("Only the current term can be closed.");
        if (nextTermId === term.id) throw AppError.badRequest("Choose a different term to continue in.");
        await tx.studentAttendanceSession.updateMany({
          where: { academicTermId: term.id, isLocked: false },
          data: { isLocked: true, lockedAt: new Date(), lockedBy: ctx.userId },
        });

        let students = 0;
        let courses = 0;
        if (nextTermId) {
          const next = await openTerm(tx, ctx, nextTermId);
          await makeCurrent(tx, ctx, next.id);
          const classes = await tx.classroom.findMany({
            where: { academicYearId: term.academicYearId },
            include: {
              studentEnrollments: {
                where: { academicTermId: term.id, isActive: true, student: { isActive: true } },
                include: { leadTeacher: true, studentInvoices: { where: { status: { not: "CANCELLED" } } } },
              },
              teacherAssignments: { where: { academicTermId: term.id }, include: { teacher: true } },
              homeroomTeachers: { where: { academicTermId: term.id, isActive: true, teacher: { isActive: true } } },
            },
          });
          for (const old of classes) {
            const target =
              next.academicYearId === old.academicYearId
                ? old
                : await tx.classroom.upsert({
                    where: { academicYearId_name: { academicYearId: next.academicYearId, name: old.name } },
                    create: {
                      branchId: ctx.branchId, academicYearId: next.academicYearId, name: old.name,
                      gradeLevel: old.gradeLevel, section: old.section, capacity: old.capacity,
                    },
                    update: {},
                  });
            for (const c of old.teacherAssignments) {
              const exists = await tx.teacherAssignment.findFirst({ where: { classroomId: target.id, academicTermId: next.id, subjectId: c.subjectId } });
              if (exists) continue;
              await tx.teacherAssignment.create({
                data: {
                  classroomId: target.id, academicTermId: next.id, subjectId: c.subjectId,
                  teacherId: c.teacher?.isActive ? c.teacherId : null, schedule: c.schedule, room: c.room, weeklyPeriods: c.weeklyPeriods,
                },
              });
              courses++;
            }
            await tx.homeroomTeacher.createMany({
              data: old.homeroomTeachers.map((h) => ({ teacherId: h.teacherId, classroomId: target.id, academicTermId: next.id })),
              skipDuplicates: true,
            });
            for (const e of old.studentEnrollments) {
              const where = { studentId_academicTermId: { studentId: e.studentId, academicTermId: next.id } };
              if (await tx.studentEnrollment.findUnique({ where })) continue;
              const enrollment = await tx.studentEnrollment.create({
                data: {
                  studentId: e.studentId, academicTermId: next.id, classroomId: target.id,
                  leadTeacherId: e.leadTeacher?.isActive ? e.leadTeacherId : null,
                },
              });
              await setTuition(tx, ctx, enrollment.id, e.studentInvoices.reduce((a, i) => a + Number(i.totalAmount), 0));
              students++;
            }
          }
        }
        await tx.academicTerm.update({ where: { id: term.id }, data: { closedAt: new Date(), isCurrent: false } });
        return { closed: term.name, students, courses };
      },
      { timeout: 55_000 },
    );
  }),
);

// ── Classes and sections ──

const classSchema = z.object({
  grade: text(60),
  section: optText(30),
  capacity: z.coerce.number().int("must be a whole number").min(1, "must be at least 1").max(1000).nullish(),
  homeroomTeacherId: optId,
});

async function setHomeroom(tx: Tx, ctx: Ctx, classroomId: string, className: string, teacherId: string | null, termId: string) {
  await lock(tx, `homeroom:${termId}`);
  if (!teacherId) {
    await tx.homeroomTeacher.updateMany({ where: { classroomId, academicTermId: termId }, data: { isActive: false } });
    return;
  }
  await activeTeacher(tx, ctx, teacherId);
  const other = await tx.homeroomTeacher.findUnique({
    where: { teacherId_academicTermId: { teacherId, academicTermId: termId } },
    include: { classroom: true, _count: { select: { attendanceSessions: true } } },
  });
  if (other && other.classroomId !== classroomId) {
    if (other.isActive || other._count.attendanceSessions) {
      throw AppError.conflict(`This teacher is already the homeroom teacher of ${other.classroom.name} this term.`);
    }
    await tx.homeroomTeacher.delete({ where: { id: other.id } });
  }
  await tx.homeroomTeacher.upsert({
    where: { classroomId_academicTermId: { classroomId, academicTermId: termId } },
    create: { classroomId, academicTermId: termId, teacherId },
    update: { teacherId, isActive: true },
  });
}

const className = (grade: string, section: string | null) => (section ? `${grade} - ${section}` : grade);

router.post(
  "/classes",
  route(["admin"], async (ctx, req) => {
    const input = parse(classSchema, req.body);
    const name = className(input.grade, input.section);
    await prisma.$transaction(async (tx) => {
      const term = await openTerm(tx, ctx);
      const clash = await tx.classroom.findFirst({ where: { academicYearId: term.academicYearId, name: { equals: name, mode: "insensitive" } } });
      if (clash) throw AppError.conflict(`${clash.name} already exists this year.`);
      const created = await tx.classroom.create({
        data: { branchId: ctx.branchId, academicYearId: term.academicYearId, name, gradeLevel: input.grade, section: input.section, capacity: input.capacity },
      });
      await setHomeroom(tx, ctx, created.id, name, input.homeroomTeacherId, term.id);
    });
    return listClasses(ctx);
  }, 201),
);

/**
 * Moves many students to other classes in one step, such as every class up a grade in a new school year.
 * All moves count from where the students are now, so Grade 1 can join Grade 2 while Grade 2 leaves for Grade 3.
 * Names, sign-ins, personal teachers, fees and earlier terms are not touched.
 */
router.post(
  "/classes/move-up",
  route(["admin"], async (ctx, req) => {
    const input = parse(
      z.object({
        termId: z.string().min(1),
        moves: z
          .array(
            z.object({
              fromClassId: z.string().min(1),
              toClassId: z.string().min(1),
              studentIds: z.array(z.string().min(1)).min(1, "is empty").max(1000),
            }),
          )
          .min(1, "is empty")
          .max(200),
      }),
      req.body,
    );
    const from = new Set(input.moves.map((m) => m.fromClassId));
    if (from.size !== input.moves.length) throw AppError.badRequest("The same class appears twice.");
    if (input.moves.some((m) => m.fromClassId === m.toClassId)) throw AppError.badRequest("Choose a different class to move into.");
    const changed = () => AppError.conflict("The class lists have changed since you opened this page. Nothing was moved. Reload and try again.");

    return prisma.$transaction(
      async (tx) => {
        const term = await openTerm(tx, ctx, input.termId);
        if (!term.isCurrent) throw changed();
        const classIds = [...new Set(input.moves.flatMap((m) => [m.fromClassId, m.toClassId]))].sort();
        for (const classId of classIds) await lock(tx, `class:${classId}`);
        const classes = await tx.classroom.findMany({
          where: { id: { in: classIds }, branchId: ctx.branchId, academicYearId: term.academicYearId },
        });
        if (classes.length !== classIds.length) throw changed();
        const nameOf = new Map(classes.map((c) => [c.id, c.name]));

        const enrolled = await tx.studentEnrollment.findMany({
          where: { classroomId: { in: classIds }, academicTermId: term.id, isActive: true },
          select: { id: true, studentId: true, classroomId: true },
        });
        const byStudent = new Map(enrolled.map((e) => [e.studentId, e]));
        const count = new Map(classIds.map((classId) => [classId, enrolled.filter((e) => e.classroomId === classId).length]));
        const plan = input.moves.map((m) => {
          const ids = [...new Set(m.studentIds)].map((studentId) => {
            const e = byStudent.get(studentId);
            if (e?.classroomId !== m.fromClassId) throw changed();
            return e.id;
          });
          count.set(m.fromClassId, count.get(m.fromClassId)! - ids.length);
          count.set(m.toClassId, count.get(m.toClassId)! + ids.length);
          return { toClassId: m.toClassId, ids };
        });

        // Marks belong to the class where they were earned. Marks already entered mean the old year isn't closed yet.
        const marked = await tx.assessmentResult.findFirst({
          where: { enrollmentId: { in: plan.flatMap((p) => p.ids) } },
          select: { enrollment: { select: { classroomId: true } } },
        });
        if (marked) {
          throw AppError.conflict(
            `${nameOf.get(marked.enrollment.classroomId)} already has grades in ${term.name}, so its students can't be moved together. If ${term.name} is last year's term, close it first. Nothing was moved.`,
          );
        }
        for (const c of classes) {
          const joining = plan.some((p) => p.toClassId === c.id);
          if (joining && c.capacity != null && count.get(c.id)! > c.capacity) {
            throw AppError.conflict(`${c.name} has room for ${c.capacity} students, but would have ${count.get(c.id)}. Nothing was moved.`);
          }
        }

        for (const p of plan) await tx.studentEnrollment.updateMany({ where: { id: { in: p.ids } }, data: { classroomId: p.toClassId } });
        return { students: plan.reduce((a, p) => a + p.ids.length, 0), classes: plan.length };
      },
      { timeout: 25_000 },
    );
  }),
);

router.put(
  "/classes/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(classSchema, req.body);
    const name = className(input.grade, input.section);
    await prisma.$transaction(async (tx) => {
      const term = await openTerm(tx, ctx);
      await lock(tx, `class:${id(req)}`);
      const existing = await tx.classroom.findFirst({ where: { id: id(req), branchId: ctx.branchId } });
      if (!existing) throw AppError.notFound("Class not found.");
      const clash = await tx.classroom.findFirst({
        where: { academicYearId: existing.academicYearId, name: { equals: name, mode: "insensitive" }, NOT: { id: existing.id } },
      });
      if (clash) throw AppError.conflict(`${clash.name} already exists this year.`);
      const students = await tx.studentEnrollment.count({ where: { classroomId: existing.id, academicTermId: term.id, isActive: true } });
      if (input.capacity != null && students > input.capacity) throw AppError.conflict(`${existing.name} already has ${students} students.`);
      await tx.classroom.update({
        where: { id: existing.id },
        data: { name, gradeLevel: input.grade, section: input.section, capacity: input.capacity ?? null },
      });
      await setHomeroom(tx, ctx, existing.id, name, input.homeroomTeacherId, term.id);
    });
    return listClasses(ctx);
  }),
);

router.delete(
  "/classes/:id",
  route(["admin"], async (ctx, req) => {
    await prisma.$transaction(async (tx) => {
      await lock(tx, `class:${id(req)}`);
      const existing = await tx.classroom.findFirst({
        where: { id: id(req), branchId: ctx.branchId },
        include: { _count: { select: { studentEnrollments: true, teacherAssignments: true, studentAttendanceSessions: true } } },
      });
      if (!existing) throw AppError.notFound("Class not found.");
      const { studentEnrollments, teacherAssignments, studentAttendanceSessions } = existing._count;
      if (studentEnrollments + teacherAssignments + studentAttendanceSessions > 0) {
        throw AppError.conflict(`${existing.name} has students, courses or records attached, so it can't be deleted.`);
      }
      await tx.classroom.delete({ where: { id: existing.id } });
    });
    return listClasses(ctx);
  }),
);

// ── Courses: one subject taught to one class ──

const courseSchema = z.object({
  name: text(),
  code: optText(30),
  description: optText(500),
  classId: z.string({ error: "is required" }).min(1, "is required"),
  teacherId: optId,
  schedule: optText(120),
  room: optText(60),
});

async function findOrCreateSubject(tx: Tx, ctx: Ctx, input: z.infer<typeof courseSchema>) {
  await lock(tx, `subjects:${ctx.organizationId}`);
  const existing = await tx.subject.findFirst({
    where: { organizationId: ctx.organizationId, name: { equals: input.name, mode: "insensitive" } },
  });
  if (existing) {
    return tx.subject.update({ where: { id: existing.id }, data: { isActive: true, ...(input.description && { description: input.description }) } });
  }
  let code = input.code?.toUpperCase();
  if (code) {
    const taken = await tx.subject.findFirst({ where: { organizationId: ctx.organizationId, code } });
    if (taken) throw AppError.conflict(`Course code ${code} is already used by ${taken.name}.`);
  } else {
    let n = await tx.subject.count({ where: { organizationId: ctx.organizationId } });
    do code = `SUB-${String(++n).padStart(3, "0")}`;
    while (await tx.subject.findFirst({ where: { organizationId: ctx.organizationId, code } }));
  }
  return tx.subject.create({
    data: { organizationId: ctx.organizationId, branchId: ctx.branchId, code, name: input.name, description: input.description },
  });
}

async function checkCourse(tx: Tx, ctx: Ctx, input: z.infer<typeof courseSchema>, term: { id: string; academicYearId: string }, courseId?: string) {
  const classroom = await tx.classroom.findFirst({ where: { id: input.classId, branchId: ctx.branchId, academicYearId: term.academicYearId } });
  if (!classroom) throw AppError.badRequest("The selected class was not found in this academic year.");
  if (input.teacherId) await activeTeacher(tx, ctx, input.teacherId);
  const subject = await findOrCreateSubject(tx, ctx, input);
  const duplicate = await tx.teacherAssignment.findFirst({
    where: { subjectId: subject.id, classroomId: classroom.id, academicTermId: term.id, ...(courseId && { NOT: { id: courseId } }) },
  });
  if (duplicate) throw AppError.conflict(`${classroom.name} already has ${subject.name} this term.`);
  return { subject, classroom };
}

router.post(
  "/courses",
  route(["admin"], async (ctx, req) => {
    const input = parse(courseSchema, req.body);
    const courseId = await prisma.$transaction(async (tx) => {
      const term = await openTerm(tx, ctx);
      const { subject, classroom } = await checkCourse(tx, ctx, input, term);
      const course = await tx.teacherAssignment.create({
        data: { subjectId: subject.id, classroomId: classroom.id, academicTermId: term.id, teacherId: input.teacherId, schedule: input.schedule, room: input.room },
      });
      return course.id;
    });
    return (await listCourses(ctx, courseId))[0];
  }, 201),
);

router.put(
  "/courses/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(courseSchema, req.body);
    await prisma.$transaction(async (tx) => {
      const course = await tx.teacherAssignment.findFirst({
        where: { id: id(req), classroom: { branchId: ctx.branchId } },
        include: { _count: { select: { assessments: true, attendanceSessions: true } } },
      });
      if (!course) throw AppError.notFound("Course not found.");
      const term = await openTerm(tx, ctx, course.academicTermId);
      const { subject, classroom } = await checkCourse(tx, ctx, input, term, course.id);
      if ((classroom.id !== course.classroomId || subject.id !== course.subjectId) && course._count.assessments + course._count.attendanceSessions > 0) {
        throw AppError.conflict("This course already has grades or attendance, so its class and subject can't change. Add a new course instead.");
      }
      await tx.teacherAssignment.update({
        where: { id: course.id },
        data: { subjectId: subject.id, classroomId: classroom.id, teacherId: input.teacherId, schedule: input.schedule, room: input.room },
      });
    });
    return (await listCourses(ctx, id(req)))[0];
  }),
);

/** Teachers may adjust only the time and room of their own courses. */
router.patch(
  "/courses/:id/schedule",
  route(["admin", "teacher"], async (ctx, req) => {
    const input = parse(z.object({ schedule: text(120), room: text(60) }), req.body);
    await prisma.$transaction(async (tx) => {
      const course = await tx.teacherAssignment.findFirst({
        where: { id: id(req), classroom: { branchId: ctx.branchId }, ...(ctx.role === "teacher" && { teacherId: ctx.profileId }) },
      });
      if (!course) throw AppError.notFound("Course not found, or it is not assigned to you.");
      await openTerm(tx, ctx, course.academicTermId);
      await tx.teacherAssignment.update({ where: { id: course.id }, data: input });
    });
    return (await listCourses(ctx, id(req)))[0];
  }),
);

router.delete(
  "/courses/:id",
  route(["admin"], async (ctx, req) => {
    await prisma.$transaction(async (tx) => {
      await lock(tx, `course:${id(req)}`);
      const course = await tx.teacherAssignment.findFirst({
        where: { id: id(req), classroom: { branchId: ctx.branchId } },
        include: { _count: { select: { assessments: true, attendanceSessions: true } } },
      });
      if (!course) throw AppError.notFound("Course not found.");
      if (course._count.assessments + course._count.attendanceSessions > 0) {
        throw AppError.conflict("This course has grades or attendance, so it can't be deleted.");
      }
      await tx.teacherAssignment.delete({ where: { id: course.id } });
    });
  }),
);

export default router;
