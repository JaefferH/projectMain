import { Prisma, StaffAttendanceStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { hashPassword } from "../config/bcrypt";
import { AppError } from "../shared/errors/AppError";
import {
  Ctx, Tx, currentTerm, dayOf, id, lock, money, num, optEmail, optText, parse, pastDay, prisma, route,
  temporaryPassword, text, toDate, username,
} from "./common";
import { STATUS, labelOf, statusSchema } from "./records";

const teacherSchema = z.object({
  fullName: text(),
  fathersName: text(),
  mothersName: optText(120),
  nationalId: text(60),
  phone: optText(40),
  email: optEmail,
  address: optText(300),
  telegramChatId: z.string().trim().regex(/^-?\d{0,20}$/, "must be a number").nullish().transform((v) => v || null),
  baseSalary: money.default(0),
  username: z.union([z.literal(""), username]).nullish(),
});

const isTeacher = { role: { some: { role: { name: "TEACHER" } } } } satisfies Prisma.UserWhereInput;

export async function listTeachers(ctx: Ctx, options: { archived?: boolean; onlyId?: string } = {}) {
  const term = await currentTerm(prisma, ctx.branchId);
  const rows = await prisma.userProfile.findMany({
    where: {
      branchId: ctx.branchId,
      isActive: !options.archived,
      user: isTeacher,
      ...(options.onlyId && { id: options.onlyId }),
      ...(ctx.role === "teacher" && { id: ctx.profileId }),
    },
    include: {
      user: { select: { username: true, telegramLinks: { where: { isActive: true } } } },
      salaryPayments: { where: { status: "PAID" }, orderBy: { paymentPeriod: "desc" } },
      teacherAssignments: { where: { academicTermId: term?.id ?? "" }, select: { id: true } },
    },
    orderBy: { fullName: "asc" },
  });
  return rows.map((t) => ({
    id: t.id,
    employeeNumber: t.employeeNumber,
    username: t.user.username,
    fullName: t.fullName,
    fathersName: t.fathersName,
    mothersName: t.mothersName,
    nationalId: t.nationalId ?? "",
    phone: t.phone,
    email: t.email,
    address: t.address,
    telegramChatId: t.telegramChatId,
    telegramLinked: Boolean(t.telegramChatId || t.user.telegramLinks.length),
    baseSalary: num(t.baseSalary),
    active: t.isActive,
    courseIds: t.teacherAssignments.map((c) => c.id),
    salaries: t.salaryPayments.map((s) => ({
      period: s.paymentPeriod,
      amount: num(s.netSalary),
      method: s.paymentMethod,
      reference: s.referenceNumber,
      paidOn: s.paymentDate && dayOf(s.paymentDate),
    })),
  }));
}

async function oneTeacher(ctx: Ctx, teacherId: string) {
  const found = (await listTeachers(ctx, { onlyId: teacherId }))[0] ?? (await listTeachers(ctx, { onlyId: teacherId, archived: true }))[0];
  if (!found) throw AppError.notFound("Teacher not found.");
  return found;
}

async function assertUsernameFree(tx: Tx, name: string, exceptUserId?: string) {
  if (await tx.user.findFirst({ where: { username: name, ...(exceptUserId && { NOT: { id: exceptUserId } }) } })) {
    throw AppError.conflict(`The username "${name}" is already taken.`);
  }
}

async function assertNationalIdFree(tx: Tx, ctx: Ctx, nationalId: string, exceptProfileId?: string) {
  await lock(tx, `staff:${ctx.branchId}`);
  const clash = await tx.userProfile.findFirst({
    where: { branchId: ctx.branchId, nationalId, user: isTeacher, ...(exceptProfileId && { NOT: { id: exceptProfileId } }) },
  });
  if (clash) {
    throw AppError.conflict(`${clash.fullName} is already registered with this National ID${clash.isActive ? "" : " (archived)"}.`);
  }
}

/** Keeps salary history: a changed salary starts a new structure instead of rewriting the old one. */
async function setSalary(tx: Tx, ctx: Ctx, profileId: string, amount: number) {
  const current = await tx.salaryStructure.findFirst({ where: { profileId, isActive: true }, orderBy: { effectiveFrom: "desc" } });
  if (current && num(current.basicSalary) === amount) return current;
  const now = new Date();
  await tx.salaryStructure.updateMany({ where: { profileId, isActive: true }, data: { isActive: false, effectiveTo: now } });
  await tx.userProfile.update({ where: { id: profileId }, data: { baseSalary: amount } });
  return tx.salaryStructure.create({ data: { profileId, branchId: ctx.branchId, basicSalary: amount, effectiveFrom: now } });
}

export const teachers = Router();

teachers.get("/", route(["admin"], (ctx, req) => listTeachers(ctx, { archived: req.query.archived === "true" })));

teachers.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const input = parse(teacherSchema, req.body);
    const initial = temporaryPassword();
    const passwordHash = await hashPassword(initial);
    const teacherId = await prisma.$transaction(async (tx) => {
      await assertNationalIdFree(tx, ctx, input.nationalId);
      const existing = await tx.userProfile.findMany({ where: { employeeNumber: { startsWith: "TCH-" } }, select: { employeeNumber: true } });
      const next = Math.max(0, ...existing.map((e) => Number(/^TCH-(\d{1,6})$/.exec(e.employeeNumber!)?.[1] ?? 0))) + 1;
      const employeeNumber = `TCH-${String(next).padStart(3, "0")}`;
      const name = input.username || employeeNumber.toLowerCase();
      await assertUsernameFree(tx, name);
      const role = await tx.role.findUniqueOrThrow({ where: { name: "TEACHER" } });
      const user = await tx.user.create({
        data: {
          organizationId: ctx.organizationId, branchId: ctx.branchId, username: name, passwordHash, mustChangePassword: true,
          role: { create: { roleId: role.id } },
          profile: {
            create: {
              branchId: ctx.branchId, employeeNumber, fullName: input.fullName, fathersName: input.fathersName, mothersName: input.mothersName,
              nationalId: input.nationalId, phone: input.phone, email: input.email, address: input.address,
              telegramChatId: input.telegramChatId, hireDate: new Date(),
            },
          },
        },
        include: { profile: true },
      });
      await setSalary(tx, ctx, user.profile!.id, input.baseSalary);
      return user.profile!.id;
    });
    const teacher = await oneTeacher(ctx, teacherId);
    return { teacher, credentials: { username: teacher.username, password: initial } };
  }, 201),
);

teachers.put(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(teacherSchema, req.body);
    const teacher = await oneTeacher(ctx, id(req));
    if (!teacher.active) throw AppError.conflict("Restore this teacher before editing the record.");
    await prisma.$transaction(async (tx) => {
      const { username: name, baseSalary, ...details } = input;
      await assertNationalIdFree(tx, ctx, input.nationalId, teacher.id);
      const profile = await tx.userProfile.update({ where: { id: teacher.id }, data: details });
      if (name) {
        await assertUsernameFree(tx, name, profile.userId);
        await tx.user.update({ where: { id: profile.userId }, data: { username: name } });
      }
      await setSalary(tx, ctx, teacher.id, baseSalary);
    });
    return oneTeacher(ctx, teacher.id);
  }),
);

/** Archives the account and frees this term's courses, students and class for reassignment. */
teachers.delete(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const teacher = await oneTeacher(ctx, id(req));
    return prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.update({ where: { id: teacher.id }, data: { isActive: false } });
      await tx.user.update({ where: { id: profile.userId }, data: { isActive: false } });
      await tx.userSession.deleteMany({ where: { userId: profile.userId } });
      const open = { academicTerm: { closedAt: null } };
      const courses = await tx.teacherAssignment.updateMany({ where: { teacherId: teacher.id, ...open }, data: { teacherId: null } });
      const students = await tx.studentEnrollment.updateMany({ where: { leadTeacherId: teacher.id, ...open }, data: { leadTeacherId: null } });
      await tx.homeroomTeacher.updateMany({ where: { teacherId: teacher.id, ...open }, data: { isActive: false } });
      return { unassignedCourses: courses.count, unassignedStudents: students.count };
    });
  }),
);

teachers.post(
  "/:id/restore",
  route(["admin"], async (ctx, req) => {
    const teacher = await oneTeacher(ctx, id(req));
    await prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.update({ where: { id: teacher.id }, data: { isActive: true } });
      await tx.user.update({ where: { id: profile.userId }, data: { isActive: true } });
    });
    return oneTeacher(ctx, teacher.id);
  }),
);

// ── Payroll ──

const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "must be a month like 2026-09");

teachers.post(
  "/:id/salaries",
  route(["admin"], async (ctx, req) => {
    const input = parse(z.object({ period, method: z.enum(["CASH", "BANK_TRANSFER", "MOBILE_MONEY"]) }), req.body);
    const teacher = await oneTeacher(ctx, id(req));
    if (!teacher.active) throw AppError.conflict("This teacher is archived.");
    if (teacher.baseSalary <= 0) throw AppError.conflict("Set this teacher's base salary first.");
    await prisma.$transaction(async (tx) => {
      await lock(tx, `salary:${teacher.id}`);
      const where = { profileId_paymentPeriod: { profileId: teacher.id, paymentPeriod: input.period } };
      const existing = await tx.salaryPayment.findUnique({ where });
      if (existing?.status === "PAID") throw AppError.conflict(`${input.period} has already been paid.`);
      const structure = await setSalary(tx, ctx, teacher.id, teacher.baseSalary);
      const [year, month] = input.period.split("-").map(Number);
      const data = {
        salaryStructureId: structure.id, basicSalary: teacher.baseSalary, netSalary: teacher.baseSalary, totalAdditions: 0, totalDeductions: 0,
        status: "PAID" as const, paymentMethod: input.method, paymentDate: new Date(), processedByUserId: ctx.userId,
        referenceNumber: `SAL-${ctx.branchCode}-${input.period}-${teacher.employeeNumber ?? teacher.id.slice(-6)}`,
      };
      await tx.salaryPayment.upsert({
        where,
        create: {
          ...data, profileId: teacher.id, branchId: ctx.branchId, paymentPeriod: input.period,
          periodStart: new Date(Date.UTC(year, month - 1, 1)), periodEnd: new Date(Date.UTC(year, month, 0)),
        },
        update: data,
      });
    });
    return oneTeacher(ctx, teacher.id);
  }, 201),
);

teachers.delete(
  "/:id/salaries/:period",
  route(["admin"], async (ctx, req) => {
    const teacher = await oneTeacher(ctx, id(req));
    const { count } = await prisma.salaryPayment.updateMany({
      where: { profileId: teacher.id, paymentPeriod: id(req, "period"), status: "PAID" },
      data: { status: "CANCELLED", processedByUserId: ctx.userId },
    });
    if (!count) throw AppError.notFound("No paid salary was found for that month.");
    return oneTeacher(ctx, teacher.id);
  }),
);

// ── Staff attendance ──

export const staffAttendance = Router();

staffAttendance.get(
  "/",
  route(["admin"], async (ctx, req) => {
    const { date } = parse(z.object({ date: pastDay }), req.query);
    const rows = await prisma.staffAttendanceRecord.findMany({ where: { branchId: ctx.branchId, attendanceDate: toDate(date) } });
    return rows.map((r) => ({ teacherId: r.profileId, status: labelOf(r.status) }));
  }),
);

staffAttendance.put(
  "/",
  route(["admin"], async (ctx, req) => {
    const input = parse(
      z.object({ date: pastDay, records: z.array(z.object({ teacherId: z.string().min(1), status: statusSchema })).min(1, "is empty").max(500) }),
      req.body,
    );
    await prisma.$transaction(async (tx) => {
      const attendanceDate = toDate(input.date);
      await lock(tx, `staff-attendance:${ctx.branchId}:${input.date}`);
      const ids = input.records.map((r) => r.teacherId);
      const profiles = await tx.userProfile.findMany({ where: { id: { in: ids }, branchId: ctx.branchId, isActive: true, user: isTeacher } });
      if (profiles.length !== new Set(ids).size || ids.length !== profiles.length) {
        throw AppError.conflict("The teacher list has changed. Reload and try again.");
      }
      const users = new Map(profiles.map((p) => [p.id, p.userId]));
      for (const r of input.records) {
        const status = STATUS[r.status] as StaffAttendanceStatus;
        const audit = { status, verifiedById: ctx.userId, verifiedAt: new Date() };
        await tx.staffAttendanceRecord.upsert({
          where: { profileId_attendanceDate: { profileId: r.teacherId, attendanceDate } },
          create: { ...audit, profileId: r.teacherId, userId: users.get(r.teacherId)!, branchId: ctx.branchId, attendanceDate },
          update: audit,
        });
      }
    });
    return { saved: input.records.length };
  }),
);

// ── Administrators ──

const adminSchema = z.object({
  fullName: text(),
  fathersName: text(),
  mothersName: optText(120),
  phone: optText(40),
  email: optEmail,
  address: optText(300),
  username,
});
const isAdmin = { role: { some: { role: { name: { in: ["ADMIN", "SUPER_ADMIN"] } } } } } satisfies Prisma.UserWhereInput;

export async function listAdmins(ctx: Ctx, onlyId?: string) {
  const rows = await prisma.userProfile.findMany({
    where: { branchId: ctx.branchId, isActive: true, user: isAdmin, ...(onlyId && { id: onlyId }) },
    include: { user: { include: { role: { include: { role: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((a) => ({
    id: a.id,
    employeeNumber: a.employeeNumber,
    fullName: a.fullName,
    fathersName: a.fathersName,
    mothersName: a.mothersName,
    phone: a.phone,
    email: a.email,
    address: a.address,
    username: a.user.username,
    isSuper: a.user.role.some((r) => r.role.name === "SUPER_ADMIN"),
    lastLoginAt: a.user.lastLoginAt,
  }));
}

async function manageableAdmin(ctx: Ctx, adminId: string) {
  const [admin] = await listAdmins(ctx, adminId);
  if (!admin) throw AppError.notFound("Administrator not found.");
  if (admin.isSuper && !ctx.isSuper) throw AppError.forbidden("Only a super administrator can change this account.");
  return admin;
}

export const admins = Router();

admins.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const { username: name, ...details } = parse(adminSchema, req.body);
    const initial = temporaryPassword();
    const passwordHash = await hashPassword(initial);
    const adminId = await prisma.$transaction(async (tx) => {
      await lock(tx, `staff:${ctx.branchId}`);
      await assertUsernameFree(tx, name);
      const role = await tx.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
      const existing = await tx.userProfile.findMany({ where: { employeeNumber: { startsWith: "ADM-" } }, select: { employeeNumber: true } });
      const next = Math.max(0, ...existing.map((e) => Number(/^ADM-(\d{1,6})$/.exec(e.employeeNumber!)?.[1] ?? 0))) + 1;
      const user = await tx.user.create({
        data: {
          organizationId: ctx.organizationId, branchId: ctx.branchId, username: name, passwordHash, mustChangePassword: true,
          role: { create: { roleId: role.id } },
          profile: { create: { ...details, branchId: ctx.branchId, employeeNumber: `ADM-${String(next).padStart(3, "0")}`, hireDate: new Date() } },
        },
        include: { profile: true },
      });
      return user.profile!.id;
    });
    const [admin] = await listAdmins(ctx, adminId);
    return { admin, credentials: { username: name, password: initial } };
  }, 201),
);

admins.put(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const { username: name, ...details } = parse(adminSchema, req.body);
    const admin = await manageableAdmin(ctx, id(req));
    await prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.update({ where: { id: admin.id }, data: details });
      await assertUsernameFree(tx, name, profile.userId);
      await tx.user.update({ where: { id: profile.userId }, data: { username: name } });
    });
    return (await listAdmins(ctx, admin.id))[0];
  }),
);

admins.delete(
  "/:id",
  route(["admin"], async (ctx, req) => {
    if (id(req) === ctx.profileId) throw AppError.conflict("You can't remove your own account.");
    const admin = await manageableAdmin(ctx, id(req));
    await prisma.$transaction(async (tx) => {
      // Two administrators removing each other at the same moment must not leave the school with none.
      await lock(tx, `staff:${ctx.branchId}`);
      const me = await tx.user.findUniqueOrThrow({ where: { id: ctx.userId } });
      if (!me.isActive) throw AppError.unauthorized("Your session has ended. Please sign in again.");
      const profile = await tx.userProfile.update({ where: { id: admin.id }, data: { isActive: false } });
      await tx.user.update({ where: { id: profile.userId }, data: { isActive: false } });
      await tx.userSession.deleteMany({ where: { userId: profile.userId } });
    });
  }),
);

// ── Password reset by an administrator ──

export const accounts = Router();

accounts.post(
  "/:id/reset-password",
  route(["admin"], async (ctx, req) => {
    const profile = await prisma.userProfile.findFirst({
      where: { id: id(req), branchId: ctx.branchId, isActive: true },
      include: { user: { include: { role: { include: { role: true } } } } },
    });
    if (!profile) throw AppError.notFound("Account not found.");
    if (profile.userId === ctx.userId) throw AppError.conflict("Change your own password in Account Settings.");
    if (profile.user.role.some((r) => r.role.name === "SUPER_ADMIN") && !ctx.isSuper) {
      throw AppError.forbidden("Only a super administrator can reset this password.");
    }
    const initial = temporaryPassword();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: profile.userId },
        data: { passwordHash: await hashPassword(initial), mustChangePassword: true, passwordChangedAt: new Date() },
      }),
      prisma.userSession.deleteMany({ where: { userId: profile.userId } }),
    ]);
    return { username: profile.user.username, password: initial };
  }),
);

