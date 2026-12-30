import { InvoiceStatus, Prisma } from "@prisma/client";
import { AppError } from "../shared/errors/AppError";
import { Ctx, Tx, lock, nextNumber, num, sum } from "./common";

type EnrollmentFees = {
  id: string;
  studentInvoices: { totalAmount: Prisma.Decimal; payments: { amount: Prisma.Decimal }[] }[];
};

/** Fee position for the current term, plus anything still owed from earlier terms. */
export function tuitionOf(enrollments: EnrollmentFees[], currentId?: string) {
  const totals = (list: EnrollmentFees[]) => {
    const invoices = list.flatMap((e) => e.studentInvoices);
    return { due: sum(invoices.map((i) => i.totalAmount)), paid: sum(invoices.flatMap((i) => i.payments.map((p) => p.amount))) };
  };
  const now = totals(enrollments.filter((e) => e.id === currentId));
  const all = totals(enrollments);
  const balance = Math.round((all.due - all.paid) * 100) / 100;
  const currentBalance = Math.round((now.due - now.paid) * 100) / 100;
  return { totalFee: now.due, amountPaid: now.paid, previousBalance: Math.round((balance - currentBalance) * 100) / 100, balance };
}

const statusFor = (total: Prisma.Decimal, paid: Prisma.Decimal): InvoiceStatus =>
  paid.gte(total) ? "PAID" : paid.gt(0) ? "PARTIALLY_PAID" : "PENDING";

export async function refreshInvoice(tx: Tx, invoiceId: string) {
  const invoice = await tx.studentInvoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true } });
  const paid = invoice.payments.reduce((a, p) => a.add(p.amount), new Prisma.Decimal(0));
  const status = statusFor(invoice.totalAmount, paid);
  await tx.studentInvoice.update({ where: { id: invoiceId }, data: { status, paidAt: status === "PAID" ? (invoice.paidAt ?? new Date()) : null } });
}

/** Sets the tuition agreed for one student in one term. */
export async function setTuition(tx: Tx, ctx: Ctx, enrollmentId: string, amount: number) {
  await lock(tx, `fees:${enrollmentId}`);
  const existing = await tx.studentInvoice.findFirst({
    where: { enrollmentId, status: { not: "CANCELLED" } },
    include: { payments: true },
    orderBy: { createdAt: "asc" },
  });
  const total = new Prisma.Decimal(amount);
  if (existing) {
    if (existing.totalAmount.equals(total)) return;
    const paid = existing.payments.reduce((a, p) => a.add(p.amount), new Prisma.Decimal(0));
    if (paid.gt(total)) throw AppError.conflict(`ETB ${num(paid)} has already been paid, so the fee can't be lower than that.`);
    await tx.studentInvoice.update({ where: { id: existing.id }, data: { amount: total, discount: 0, taxAmount: 0, totalAmount: total } });
    await refreshInvoice(tx, existing.id);
    return;
  }
  if (total.isZero()) return;

  const enrollment = await tx.studentEnrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { academicTerm: true } });
  const { academicYearId } = enrollment.academicTerm;
  const category = await tx.feeCategory.upsert({
    where: { branchId_name: { branchId: ctx.branchId, name: "Tuition Fee" } },
    create: { branchId: ctx.branchId, name: "Tuition Fee" },
    update: {},
  });
  const structure = await tx.feeStructure.upsert({
    where: { academicYearId_feeCategoryId: { academicYearId, feeCategoryId: category.id } },
    create: { academicYearId, feeCategoryId: category.id, amount: total, isRecurring: true, recurringInterval: "TERMLY" },
    update: {},
  });
  await tx.studentInvoice.create({
    data: {
      invoiceNumber: await nextNumber(tx, "invoice", ctx),
      enrollmentId,
      feeStructureId: structure.id,
      amount: total,
      totalAmount: total,
      dueDate: enrollment.academicTerm.endDate,
    },
  });
}
