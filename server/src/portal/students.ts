import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { hashPassword } from "../config/bcrypt";
import { AppError } from "../shared/errors/AppError";
import {
  Ctx, Tx, activeTeacher, assignedTo, currentTerm, day, dayOf, id, lock, money, nextNumber, num, openTerm, optId, optText,
  parse, prisma, route, sum, temporaryPassword, text, toDate,
} from "./common";
import { gradeRows } from "./records";
import { setTuition, tuitionOf } from "./tuition";

const guardianSchema = z.object({
  name: optText(120),
  relationship: optText(60),
  phone: optText(40),
  telegramChatId: z.string().trim().regex(/^-?\d{0,20}$/, "must be a number").nullish().transform((v) => v || null),
});

const studentSchema = z.object({
  fullName: text(),
  fathersName: text(),
  mothersName: optText(120),
  gender: z.enum(["MALE", "FEMALE"]).nullish(),
  phone: optText(40),
  address: optText(300),
  admissionDate: day.nullish(),
  classId: z.string({ error: "is required" }).trim().min(1, "is required"),
  leadTeacherId: optId,
  totalFee: money.default(0),
  guardian: guardianSchema.default({ name: null, relationship: null, phone: null, telegramChatId: null }),
});

const studentInclude = (termId?: string) =>
  ({
    user: { select: { username: true } },
    studentGuardians: { include: { guardian: { include: { telegramLinks: { where: { isActive: true } } } } }, orderBy: { isPrimary: "desc" } },
    studentEnrollments: {
      include: {
        classroom: true,
        leadTeacher: { select: { id: true, fullName: true } },
        studentInvoices: { where: { status: { not: "CANCELLED" } }, include: { payments: true } },
      },
      orderBy: { createdAt: "desc" },
    },
  }) satisfies Prisma.UserProfileInclude;

type StudentRow = Prisma.UserProfileGetPayload<{ include: ReturnType<typeof studentInclude> }>;

function toStudent(row: StudentRow, ctx: Ctx, termId?: string) {
  const enrollment = row.studentEnrollments.find((e) => e.academicTermId === termId && e.isActive);
  // Enrollments are newest first, so this is the class they finished the previous year in.
  const lastYear = enrollment && row.studentEnrollments.find((e) => e.classroom.academicYearId !== enrollment.classroom.academicYearId);
  const guardian = row.studentGuardians[0]?.guardian;
  return {
    id: row.id,
    registrationNumber: row.registrationNumber ?? "",
    username: row.user.username,
    fullName: row.fullName,
    fathersName: row.fathersName,
    mothersName: row.mothersName,
    gender: row.gender,
    phone: row.phone,
    address: row.address,
    admissionDate: row.admissionDate && dayOf(row.admissionDate),
    active: row.isActive,
    createdAt: row.createdAt,
    classId: enrollment?.classroomId ?? null,
    className: enrollment?.classroom.name ?? null,
    grade: enrollment?.classroom.gradeLevel ?? null,
    section: enrollment?.classroom.section ?? null,
    lastYearClassName: lastYear?.classroom.name ?? null,
    leadTeacherId: enrollment?.leadTeacher?.id ?? null,
    leadTeacherName: enrollment?.leadTeacher?.fullName ?? null,
    guardian: guardian
      ? {
          name: guardian.fullName,
          relationship: guardian.relationship,
          phone: guardian.phone,
          telegramChatId: ctx.role === "admin" ? guardian.telegramChatId : null,
          telegramLinked: Boolean(guardian.telegramChatId || guardian.telegramLinks.length),
        }
      : null,
    // Teachers don't see families' finances.
    fees: ctx.role === "teacher" ? null : tuitionOf(row.studentEnrollments, enrollment?.id),
  };
}

export async function listStudents(ctx: Ctx, options: { archived?: boolean; onlyId?: string } = {}) {
  const term = await currentTerm(prisma, ctx.branchId);
  const where: Prisma.UserProfileWhereInput = {
    branchId: ctx.branchId,
    isActive: !options.archived,
    user: { role: { some: { role: { name: "STUDENT" } } } },
    ...(options.onlyId && { id: options.onlyId }),
  };
  if (ctx.role === "student") where.AND = { id: ctx.profileId };
  if (ctx.role === "teacher") {
    if (!term) return [];
    where.studentEnrollments = { some: assignedTo(ctx.profileId, term.id) };
  }
  const rows = await prisma.userProfile.findMany({ where, include: studentInclude(), orderBy: { fullName: "asc" } });
  return rows.map((row) => toStudent(row, ctx, term?.id));
}

async function oneStudent(ctx: Ctx, studentId: string) {
  const [active] = await listStudents(ctx, { onlyId: studentId });
  if (active) return active;
  const [archived] = ctx.role === "admin" ? await listStudents(ctx, { onlyId: studentId, archived: true }) : [];
  if (!archived) throw AppError.notFound("Student not found.");
  return archived;
}

/** Puts a student in a class for the current term, or moves them there. */
export async function placeInClass(tx: Tx, ctx: Ctx, studentId: string, classId: string, leadTeacherId: string | null) {
  const term = await openTerm(tx, ctx);
  await lock(tx, `class:${classId}`);
  const classroom = await tx.classroom.findFirst({ where: { id: classId, branchId: ctx.branchId } });
  if (!classroom) throw AppError.badRequest("The selected class was not found.");
  if (classroom.academicYearId !== term.academicYearId) throw AppError.badRequest(`${classroom.name} belongs to a different academic year.`);
  if (leadTeacherId) await activeTeacher(tx, ctx, leadTeacherId);

  const current = await tx.studentEnrollment.findUnique({
    where: { studentId_academicTermId: { studentId, academicTermId: term.id } },
  });
  if (!current?.isActive || current.classroomId !== classId) {
    const taken = await tx.studentEnrollment.count({ where: { classroomId: classId, academicTermId: term.id, isActive: true } });
    if (classroom.capacity != null && taken >= classroom.capacity) {
      throw AppError.conflict(`${classroom.name} is full (${taken} of ${classroom.capacity}).`);
    }
  }
  return tx.studentEnrollment.upsert({
    where: { studentId_academicTermId: { studentId, academicTermId: term.id } },
    create: { studentId, academicTermId: term.id, classroomId: classId, leadTeacherId },
    update: { classroomId: classId, leadTeacherId, isActive: true },
  });
}

async function saveGuardian(tx: Tx, ctx: Ctx, studentId: string, input: z.infer<typeof studentSchema>) {
  const { name, relationship, phone, telegramChatId } = input.guardian;
  const data = { fullName: name ?? input.fathersName, relationship: relationship ?? "Father", phone, telegramChatId };
  const link = await tx.studentGuardian.findFirst({ where: { studentId }, orderBy: { isPrimary: "desc" } });
  if (link) {
    await tx.guardian.update({ where: { id: link.guardianId }, data });
    return;
  }
  // Brothers and sisters share one guardian record when both name and phone match.
  if (phone) await lock(tx, `guardian:${ctx.branchId}:${phone}`);
  const known = phone && (await tx.guardian.findFirst({ where: { branchId: ctx.branchId, phone, fullName: data.fullName } }));
  const guardian = known || (await tx.guardian.create({ data: { ...data, branchId: ctx.branchId } }));
  await tx.studentGuardian.create({ data: { studentId, guardianId: guardian.id, isPrimary: true } });
}

const router = Router();

router.get("/", route(["admin"], (ctx, req) => listStudents(ctx, { archived: req.query.archived === "true" })));

router.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const input = parse(studentSchema, req.body);
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    const studentId = await prisma.$transaction(async (tx) => {
      const registrationNumber = await nextNumber(tx, "student", ctx);
      const role = await tx.role.findUniqueOrThrow({ where: { name: "STUDENT" } });
      const user = await tx.user.create({
        data: {
          organizationId: ctx.organizationId,
          branchId: ctx.branchId,
          username: registrationNumber.toLowerCase(),
          passwordHash,
          mustChangePassword: true,
          role: { create: { roleId: role.id } },
          profile: {
            create: {
              branchId: ctx.branchId,
              registrationNumber,
              fullName: input.fullName,
              fathersName: input.fathersName,
              mothersName: input.mothersName,
              gender: input.gender,
              phone: input.phone,
              address: input.address,
              admissionDate: input.admissionDate ? toDate(input.admissionDate) : new Date(),
            },
          },
        },
        include: { profile: true },
      });
      const profileId = user.profile!.id;
      await saveGuardian(tx, ctx, profileId, input);
      const enrollment = await placeInClass(tx, ctx, profileId, input.classId, input.leadTeacherId);
      await setTuition(tx, ctx, enrollment.id, input.totalFee);
      return profileId;
    });
    const student = await oneStudent(ctx, studentId);
    return { student, credentials: { username: student.username, password } };
  }, 201),
);

router.put(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(studentSchema, req.body);
    const student = await oneStudent(ctx, id(req));
    if (!student.active) throw AppError.conflict("Restore this student before editing the record.");
    await prisma.$transaction(async (tx) => {
      await tx.userProfile.update({
        where: { id: student.id },
        data: {
          fullName: input.fullName,
          fathersName: input.fathersName,
          mothersName: input.mothersName,
          gender: input.gender,
          phone: input.phone,
          address: input.address,
          ...(input.admissionDate && { admissionDate: toDate(input.admissionDate) }),
        },
      });
      await saveGuardian(tx, ctx, student.id, input);
      const enrollment = await placeInClass(tx, ctx, student.id, input.classId, input.leadTeacherId);
      await setTuition(tx, ctx, enrollment.id, input.totalFee);
    });
    return oneStudent(ctx, student.id);
  }),
);

/** Archives rather than erases: grades, attendance and receipts must survive a student leaving. */
router.delete(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const student = await oneStudent(ctx, id(req));
    const term = await currentTerm(prisma, ctx.branchId);
    await prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.update({ where: { id: student.id }, data: { isActive: false } });
      await tx.user.update({ where: { id: profile.userId }, data: { isActive: false } });
      await tx.userSession.deleteMany({ where: { userId: profile.userId } });
      if (term) await tx.studentEnrollment.updateMany({ where: { studentId: student.id, academicTermId: term.id }, data: { isActive: false } });
    });
  }),
);

router.post(
  "/:id/restore",
  route(["admin"], async (ctx, req) => {
    const student = await oneStudent(ctx, id(req));
    if (student.active) return student;
    await prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.update({ where: { id: student.id }, data: { isActive: true } });
      await tx.user.update({ where: { id: profile.userId }, data: { isActive: true } });
      const term = await currentTerm(tx, ctx.branchId);
      const old = term && (await tx.studentEnrollment.findUnique({
        where: { studentId_academicTermId: { studentId: student.id, academicTermId: term.id } },
        include: { leadTeacher: { select: { isActive: true } } },
      }));
      if (old) await placeInClass(tx, ctx, student.id, old.classroomId, old.leadTeacher?.isActive ? old.leadTeacherId : null);
    });
    return oneStudent(ctx, student.id);
  }),
);

/** Everything on file for one student, term by term. */
router.get(
  "/:id/record",
  route(["admin", "teacher", "student"], async (ctx, req) => {
    const student = await oneStudent(ctx, id(req));
    const enrollments = await prisma.studentEnrollment.findMany({
      where: { studentId: student.id },
      include: {
        classroom: { select: { name: true } },
        academicTerm: { include: { academicYear: { select: { name: true } } } },
        attendanceRecords: { select: { status: true } },
        studentInvoices: { where: { status: { not: "CANCELLED" } }, include: { payments: { orderBy: { paymentDate: "desc" } } } },
      },
      orderBy: { academicTerm: { startDate: "desc" } },
    });
    const grades = await gradeRows({ enrollment: { studentId: student.id } });
    return {
      student,
      terms: enrollments.map((e) => {
        const count = (...s: string[]) => e.attendanceRecords.filter((r) => s.includes(r.status)).length;
        return {
          termId: e.academicTermId,
          termName: `${e.academicTerm.name}, ${e.academicTerm.academicYear.name}`,
          className: e.classroom.name,
          closed: Boolean(e.academicTerm.closedAt),
          attendance: { present: count("PRESENT", "LATE", "HALF_DAY"), absent: count("ABSENT"), permission: count("EXCUSED"), total: e.attendanceRecords.length },
          grades: grades.filter((g) => g.termId === e.academicTermId),
          fees:
            ctx.role === "teacher"
              ? null
              : {
                  total: sum(e.studentInvoices.map((i) => i.totalAmount)),
                  paid: sum(e.studentInvoices.flatMap((i) => i.payments.map((p) => p.amount))),
                  payments: e.studentInvoices.flatMap((i) =>
                    i.payments.map((p) => ({
                      id: p.id,
                      receiptNumber: p.receiptNumber,
                      amount: num(p.amount),
                      method: p.paymentMethod,
                      date: dayOf(p.paymentDate),
                      notes: p.notes,
                    })),
                  ),
                },
        };
      }),
    };
  }),
);

export default router;
