import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { AppError } from "../shared/errors/AppError";

export type Tx = Prisma.TransactionClient;
export type Role = "admin" | "teacher" | "student";

export interface Ctx {
  userId: string;
  profileId: string;
  organizationId: string;
  branchId: string;
  branchCode: string;
  role: Role;
  isSuper: boolean;
}

/** Who is calling. Derived from the server-side session only, never from request input. */
export function ctxOf(req: Request): Ctx {
  const user = req.user;
  if (!user) throw AppError.unauthorized("Please sign in.");
  const branch = user.profile?.branch;
  if (!user.profile || !branch) throw AppError.forbidden("Your account has no school profile.");
  const names = user.roles.map((r) => r.name);
  const isSuper = names.includes("SUPER_ADMIN");
  const role: Role | null =
    isSuper || names.includes("ADMIN") ? "admin" : names.includes("TEACHER") ? "teacher" : names.includes("STUDENT") ? "student" : null;
  if (!role) throw AppError.forbidden("Your account has no role.");
  return {
    userId: user.id,
    profileId: user.profile.id,
    organizationId: user.organizationId,
    branchId: branch.id,
    branchCode: branch.code,
    role,
    isSuper,
  };
}

/** Wraps a handler, checks the caller's role, and sends the result as JSON. */
export function route(roles: Role[], fn: (ctx: Ctx, req: Request) => Promise<unknown>, status = 200): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = ctxOf(req);
      if (!roles.includes(ctx.role)) throw AppError.forbidden("You don't have permission to do this.");
      const data = await fn(ctx, req);
      res.status(status).json({ success: true, data: data ?? null });
    } catch (error) {
      next(error);
    }
  };
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join(".");
  throw AppError.badRequest(field ? `${field}: ${issue.message}` : (issue?.message ?? "Invalid input."));
}

export const id = (req: Request, name = "id") => {
  const value = req.params[name];
  return String(Array.isArray(value) ? value[0] : value);
};

// ── Field schemas ──
export const text = (max = 120) => z.string().trim().min(1, "is required").max(max, `must be at most ${max} characters`);
export const optText = (max = 200) =>
  z.string().trim().max(max, `must be at most ${max} characters`).nullish().transform((v) => v || null);
export const optId = z.string().trim().max(60).nullish().transform((v) => v || null);
export const money = z.coerce
  .number({ error: "must be a number" })
  .min(0, "cannot be negative")
  .max(9_999_999_999, "is too large")
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "can have at most 2 decimal places");
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date like 2026-09-01")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "is not a real date");
export const pastDay = day.refine(
  // The school's clock can be ahead of UTC, so allow today's date anywhere on earth.
  (s) => new Date(`${s}T00:00:00Z`).getTime() <= Date.now() + 14 * 3600_000,
  "cannot be in the future",
);
export const optEmail = z
  .union([z.literal(""), z.email("must be a valid email address").max(200)])
  .nullish()
  .transform((v) => v?.toLowerCase() || null);
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/, "must be 3 to 40 letters, numbers, dots, dashes or underscores");
export const password = z
  .string()
  .min(8, "must be at least 8 characters")
  .refine((v) => Buffer.byteLength(v) <= 72, "is too long");

export const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
export const dayOf = (d: Date) => d.toISOString().slice(0, 10);
export const num = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);
export const sum = (values: (Prisma.Decimal | number | null)[]) =>
  num(values.reduce<Prisma.Decimal>((a, v) => a.add(v ?? 0), new Prisma.Decimal(0)));

/**
 * Serialises work on one thing (a class, an invoice, a number sequence) until the transaction ends,
 * so two people acting at once can't overfill a class or be given the same receipt number.
 */
export async function lock(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export async function nextNumber(tx: Tx, kind: "student" | "receipt" | "invoice" | "voucher" | "revenue", ctx: Ctx) {
  await lock(tx, `seq:${kind}`);
  const year = new Date().getUTCFullYear();
  const prefix = {
    student: "STU-",
    receipt: `RCP-${ctx.branchCode}-${year}-`,
    invoice: `INV-${ctx.branchCode}-${year}-`,
    voucher: `VCH-${ctx.branchCode}-${year}-`,
    revenue: `REV-${ctx.branchCode}-${year}-`,
  }[kind];
  const [table, column] = {
    student: ["UserProfile", "registrationNumber"],
    receipt: ["Payment", "receiptNumber"],
    invoice: ["StudentInvoice", "invoiceNumber"],
    voucher: ["Expense", "voucherNumber"],
    revenue: ["Revenue", "receiptNumber"],
  }[kind].map((n) => Prisma.raw(`"${n}"`));
  const start = prefix.length + 1;
  const rows = await tx.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(${column} FROM ${start}::int) AS INTEGER)) AS max FROM ${table}
    WHERE starts_with(${column}, ${prefix}) AND SUBSTRING(${column} FROM ${start}::int) ~ '^[0-9]{1,9}$'`;
  return prefix + String(Number(rows[0]?.max ?? 0) + 1).padStart(4, "0");
}

/** Shown once to the administrator, who hands it over; the owner must replace it at first sign-in. */
export function temporaryPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const group = () => Array.from({ length: 4 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  return `${group()}-${group()}-${group()}`;
}

export async function currentTerm(db: Tx, branchId: string) {
  return db.academicTerm.findFirst({
    where: { isCurrent: true, closedAt: null, academicYear: { branchId } },
    include: { academicYear: { select: { id: true, name: true } } },
    orderBy: { startDate: "desc" },
  });
}

/** Refuses writes once a term is closed. The lock makes a write and a closure wait for each other. */
export async function openTerm(tx: Tx, ctx: Ctx, termId?: string) {
  await lock(tx, `term:${ctx.branchId}`);
  const term = termId
    ? await tx.academicTerm.findFirst({
        where: { id: termId, academicYear: { branchId: ctx.branchId } },
        include: { academicYear: { select: { id: true, name: true } } },
      })
    : await currentTerm(tx, ctx.branchId);
  if (!term) throw AppError.conflict("There is no active term. Create one in Academic Setup first.");
  if (term.closedAt) throw AppError.conflict(`${term.name} is closed. Its records can no longer be changed.`);
  return term;
}

export async function activeTeacher(tx: Tx, ctx: Ctx, teacherId: string) {
  const teacher = await tx.userProfile.findFirst({
    where: { id: teacherId, branchId: ctx.branchId, isActive: true, user: { role: { some: { role: { name: "TEACHER" } } } } },
  });
  if (!teacher) throw AppError.badRequest("The selected teacher was not found or is no longer active.");
  return teacher;
}

/** The students a teacher may see: taught in a course, homeroom class, or assigned personally. */
export function assignedTo(teacherId: string, termId: string): Prisma.StudentEnrollmentWhereInput {
  return {
    isActive: true,
    academicTermId: termId,
    student: { isActive: true },
    OR: [
      { leadTeacherId: teacherId },
      { classroom: { teacherAssignments: { some: { teacherId, academicTermId: termId } } } },
      { classroom: { homeroomTeachers: { some: { teacherId, academicTermId: termId, isActive: true } } } },
    ],
  };
}

export { prisma };
