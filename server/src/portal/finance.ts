import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../shared/errors/AppError";
import { Ctx, Tx, dayOf, id, lock, money, nextNumber, num, optText, parse, pastDay, prisma, route, text, toDate } from "./common";
import { refreshInvoice } from "./tuition";

export type LedgerEntry = {
  id: string;
  source: "revenue" | "expense" | "fee" | "salary";
  type: "Income" | "Outcome";
  category: string;
  description: string;
  amount: number;
  date: string;
  reference: string | null;
};

/** One ledger built from the real records, so fees and salaries are never typed in twice. */
export async function listLedger(ctx: Ctx): Promise<LedgerEntry[]> {
  const where = { branchId: ctx.branchId };
  const [revenues, expenses, payments, salaries] = await Promise.all([
    prisma.revenue.findMany({ where, include: { category: true } }),
    prisma.expense.findMany({ where: { ...where, status: "APPROVED" }, include: { category: true } }),
    prisma.payment.findMany({
      where: { invoice: { enrollment: { classroom: where } } },
      include: { invoice: { include: { enrollment: { include: { student: { select: { fullName: true, registrationNumber: true } } } } } } },
    }),
    prisma.salaryPayment.findMany({ where: { ...where, status: "PAID" }, include: { profile: { select: { fullName: true } } } }),
  ]);
  const entries: LedgerEntry[] = [
    ...revenues.map((r) => ({
      id: r.id, source: "revenue" as const, type: "Income" as const, category: r.category.name, description: r.description ?? "",
      amount: num(r.amount), date: dayOf(r.receivedDate), reference: r.receiptNumber,
    })),
    ...expenses.map((e) => ({
      id: e.id, source: "expense" as const, type: "Outcome" as const, category: e.category.name, description: e.description ?? "",
      amount: num(e.amount), date: dayOf(e.expenseDate), reference: e.voucherNumber,
    })),
    ...payments.map((p) => {
      const { student } = p.invoice.enrollment;
      return {
        id: p.id, source: "fee" as const, type: "Income" as const, category: "Tuition Fee",
        description: `${student.fullName} (${student.registrationNumber})`, amount: num(p.amount), date: dayOf(p.paymentDate), reference: p.receiptNumber,
      };
    }),
    ...salaries.map((s) => ({
      id: s.id, source: "salary" as const, type: "Outcome" as const, category: "Teacher Salary",
      description: `${s.profile.fullName}, ${s.paymentPeriod}`, amount: num(s.netSalary), date: dayOf(s.paymentDate ?? s.createdAt), reference: s.referenceNumber,
    })),
  ];
  return entries.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

const entrySchema = z.object({
  type: z.enum(["Income", "Outcome"]),
  category: text(80),
  description: optText(300),
  amount: money.refine((n) => n > 0, "must be more than zero"),
  date: pastDay,
});

async function createEntry(tx: Tx, ctx: Ctx, input: z.infer<typeof entrySchema>) {
  const key = { branchId_name: { branchId: ctx.branchId, name: input.category } };
  const create = { branchId: ctx.branchId, name: input.category };
  if (input.type === "Income") {
    const category = await tx.revenueCategory.upsert({ where: key, create, update: {} });
    await tx.revenue.create({
      data: {
        branchId: ctx.branchId, categoryId: category.id, amount: input.amount, description: input.description, receivedDate: toDate(input.date),
        receivedByUserId: ctx.userId, receiptNumber: await nextNumber(tx, "revenue", ctx),
      },
    });
  } else {
    const category = await tx.expenseCategory.upsert({ where: key, create, update: {} });
    await tx.expense.create({
      data: {
        branchId: ctx.branchId, categoryId: category.id, amount: input.amount, description: input.description, expenseDate: toDate(input.date),
        createdByUserId: ctx.userId, approvedByUserId: ctx.userId, approvedAt: new Date(), status: "APPROVED",
        voucherNumber: await nextNumber(tx, "voucher", ctx),
      },
    });
  }
}

async function removeEntry(tx: Tx, ctx: Ctx, source: string, entryId: string) {
  const where = { id: entryId, branchId: ctx.branchId };
  const { count } =
    source === "revenue" ? await tx.revenue.deleteMany({ where }) : source === "expense" ? await tx.expense.deleteMany({ where }) : { count: -1 };
  if (count === -1) throw AppError.badRequest("Fee and salary entries are managed from the student or teacher record.");
  if (!count) throw AppError.notFound("Ledger entry not found.");
}

export const ledger = Router();

ledger.get("/", route(["admin"], (ctx) => listLedger(ctx)));

ledger.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const input = parse(entrySchema, req.body);
    await prisma.$transaction((tx) => createEntry(tx, ctx, input));
    return listLedger(ctx);
  }, 201),
);

ledger.put(
  "/:source/:id",
  route(["admin"], async (ctx, req) => {
    const input = parse(entrySchema, req.body);
    const source = id(req, "source");
    await prisma.$transaction(async (tx) => {
      const sameKind = (source === "revenue") === (input.type === "Income");
      if (!sameKind || !["revenue", "expense"].includes(source)) {
        await removeEntry(tx, ctx, source, id(req));
        return createEntry(tx, ctx, input);
      }
      const key = { branchId_name: { branchId: ctx.branchId, name: input.category } };
      const create = { branchId: ctx.branchId, name: input.category };
      const where = { id: id(req), branchId: ctx.branchId };
      const shared = { amount: input.amount, description: input.description };
      const { count } =
        source === "revenue"
          ? await tx.revenue.updateMany({
              where, data: { ...shared, receivedDate: toDate(input.date), categoryId: (await tx.revenueCategory.upsert({ where: key, create, update: {} })).id },
            })
          : await tx.expense.updateMany({
              where, data: { ...shared, expenseDate: toDate(input.date), categoryId: (await tx.expenseCategory.upsert({ where: key, create, update: {} })).id },
            });
      if (!count) throw AppError.notFound("Ledger entry not found.");
    });
    return listLedger(ctx);
  }),
);

ledger.delete(
  "/:source/:id",
  route(["admin"], async (ctx, req) => {
    await prisma.$transaction((tx) => removeEntry(tx, ctx, id(req, "source"), id(req)));
    return listLedger(ctx);
  }),
);

// ── Student fee payments ──

export const payments = Router();

payments.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const input = parse(
      z.object({
        studentId: z.string().min(1),
        amount: money.refine((n) => n > 0, "must be more than zero"),
        method: z.enum(["CASH", "BANK_TRANSFER", "MOBILE_MONEY"]),
        date: pastDay,
        notes: optText(300),
      }),
      req.body,
    );
    const receipts = await prisma.$transaction(async (tx) => {
      await lock(tx, `payments:${input.studentId}`);
      const student = await tx.userProfile.findFirst({ where: { id: input.studentId, branchId: ctx.branchId } });
      if (!student) throw AppError.notFound("Student not found.");
      const invoices = await tx.studentInvoice.findMany({
        where: { enrollment: { studentId: student.id }, status: { notIn: ["CANCELLED", "WAIVED"] } },
        include: { payments: true },
        orderBy: { issuedAt: "asc" },
      });
      let left = new Prisma.Decimal(input.amount);
      const made: { receiptNumber: string; amount: number }[] = [];
      // Oldest debt first.
      for (const invoice of invoices) {
        // Same lock as a fee change, so the fee can't drop below what is being paid.
        await lock(tx, `fees:${invoice.enrollmentId}`);
        const fresh = await tx.studentInvoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { payments: true } });
        const owed = fresh.payments.reduce((a, p) => a.sub(p.amount), fresh.totalAmount);
        if (owed.lte(0) || left.lte(0)) continue;
        const amount = Prisma.Decimal.min(owed, left);
        const receiptNumber = await nextNumber(tx, "receipt", ctx);
        await tx.payment.create({
          data: { invoiceId: invoice.id, amount, receiptNumber, paymentMethod: input.method, paymentDate: toDate(input.date), notes: input.notes, receivedByUserId: ctx.userId },
        });
        await refreshInvoice(tx, invoice.id);
        made.push({ receiptNumber, amount: num(amount) });
        left = left.sub(amount);
      }
      if (left.gt(0)) {
        const owed = num(new Prisma.Decimal(input.amount).sub(left));
        throw AppError.conflict(owed ? `Only ETB ${owed} is owed.` : "This student has no unpaid fees.");
      }
      return made;
    });
    return { receipts };
  }, 201),
);

payments.delete(
  "/:id",
  route(["admin"], async (ctx, req) => {
    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: id(req), invoice: { enrollment: { student: { branchId: ctx.branchId } } } },
        include: { invoice: { select: { enrollmentId: true } } },
      });
      if (!payment) throw AppError.notFound("Payment not found.");
      await lock(tx, `fees:${payment.invoice.enrollmentId}`);
      await tx.payment.delete({ where: { id: payment.id } });
      await refreshInvoice(tx, payment.invoiceId);
    });
  }),
);
