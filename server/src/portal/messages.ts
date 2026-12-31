import { AnnouncementType, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { AppError } from "../shared/errors/AppError";
import { telegramService } from "../shared/services/telegram.service";
import { TelegramLinkUtils } from "../shared/utils/telegram-link.utils";
import { Ctx, currentTerm, day, dayOf, id, optId, parse, prisma, route, text, toDate } from "./common";

// ── Announcements ──

const announcementSchema = z.object({
  title: text(160),
  content: text(4000),
  type: z.enum(AnnouncementType).default("GENERAL"),
  audience: z.enum(["ALL", "TEACHER", "STUDENT"]),
  classId: optId,
  eventDate: day.nullish(),
  expiresOn: day.nullish(),
});

export async function listAnnouncements(ctx: Ctx) {
  const today = toDate(dayOf(new Date()));
  const where: Prisma.AnnouncementWhereInput = { branchId: ctx.branchId };
  if (ctx.role !== "admin") {
    const term = await currentTerm(prisma, ctx.branchId);
    const classes = term
      ? await prisma.classroom.findMany({
          where:
            ctx.role === "student"
              ? { studentEnrollments: { some: { studentId: ctx.profileId, academicTermId: term.id, isActive: true } } }
              : {
                  OR: [
                    { teacherAssignments: { some: { teacherId: ctx.profileId, academicTermId: term.id } } },
                    { homeroomTeachers: { some: { teacherId: ctx.profileId, academicTermId: term.id, isActive: true } } },
                  ],
                },
          select: { id: true },
        })
      : [];
    where.isPublished = true;
    where.targetAudience = { hasSome: ["ALL", ctx.role.toUpperCase()] };
    where.AND = [
      { OR: [{ endDate: null }, { endDate: { gte: today } }] },
      { OR: [{ targetClassroomIds: { isEmpty: true } }, { targetClassroomIds: { hasSome: classes.map((c) => c.id) } }] },
    ];
  }
  const rows = await prisma.announcement.findMany({ where, orderBy: { createdAt: "desc" }, take: 50 });
  return rows.map((a) => ({
    id: a.id,
    title: a.title,
    content: a.content,
    type: a.type,
    audience: a.targetAudience[0] ?? "ALL",
    classId: a.targetClassroomIds[0] ?? null,
    eventDate: a.eventDate && dayOf(a.eventDate),
    expiresOn: a.endDate && dayOf(a.endDate),
    date: dayOf(a.createdAt),
  }));
}

async function announcementData(ctx: Ctx, body: unknown) {
  const input = parse(announcementSchema, body);
  if (input.classId && !(await prisma.classroom.findFirst({ where: { id: input.classId, branchId: ctx.branchId } }))) {
    throw AppError.badRequest("The selected class was not found.");
  }
  return {
    title: input.title,
    content: input.content,
    type: input.type,
    targetAudience: [input.audience],
    targetClassroomIds: input.classId ? [input.classId] : [],
    eventDate: input.eventDate ? toDate(input.eventDate) : null,
    endDate: input.expiresOn ? toDate(input.expiresOn) : null,
  };
}

export const announcements = Router();

announcements.post(
  "/",
  route(["admin"], async (ctx, req) => {
    const data = await announcementData(ctx, req.body);
    await prisma.announcement.create({ data: { ...data, branchId: ctx.branchId, isPublished: true, publishedAt: new Date(), publishedBy: ctx.userId } });
    return listAnnouncements(ctx);
  }, 201),
);

announcements.put(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const data = await announcementData(ctx, req.body);
    const { count } = await prisma.announcement.updateMany({ where: { id: id(req), branchId: ctx.branchId }, data });
    if (!count) throw AppError.notFound("Announcement not found.");
    return listAnnouncements(ctx);
  }),
);

announcements.delete(
  "/:id",
  route(["admin"], async (ctx, req) => {
    const { count } = await prisma.announcement.deleteMany({ where: { id: id(req), branchId: ctx.branchId } });
    if (!count) throw AppError.notFound("Announcement not found.");
    return listAnnouncements(ctx);
  }),
);

// ── Telegram ──

type Recipient = { chatIds: string[]; parent: string; students: string[] };

const TARGETS = ["guardians", "teachers", "class", "student", "teacher"] as const;

/** `targetId` is the class, student or teacher when the target is a single one. */
async function recipients(ctx: Ctx, target: (typeof TARGETS)[number], targetId: string | null): Promise<Recipient[]> {
  if (target === "teachers" || target === "teacher") {
    const rows = await prisma.userProfile.findMany({
      where: { ...(target === "teacher" && { id: targetId ?? "" }), branchId: ctx.branchId, isActive: true, user: { role: { some: { role: { name: "TEACHER" } } } } },
      include: { user: { include: { telegramLinks: { where: { isActive: true } } } } },
    });
    return rows.map((t) => ({
      chatIds: [...new Set([t.telegramChatId, ...t.user.telegramLinks.map((l) => l.chatId)].filter((c): c is string => Boolean(c)))],
      parent: t.fullName,
      students: [],
    }));
  }
  const term = target === "student" ? null : await currentTerm(prisma, ctx.branchId);
  // One student can be reached even without a class this term.
  const student: Prisma.UserProfileWhereInput =
    target === "student"
      ? { id: targetId ?? "", isActive: true }
      : { isActive: true, studentEnrollments: { some: { academicTermId: term?.id ?? "", isActive: true, ...(target === "class" && { classroomId: targetId ?? "" }) } } };
  const rows = await prisma.guardian.findMany({
    where: { branchId: ctx.branchId, students: { some: { student } } },
    include: { telegramLinks: { where: { isActive: true } }, students: { where: { student }, include: { student: { select: { fullName: true } } } } },
  });
  return rows.map((g) => ({
    chatIds: [...new Set([g.telegramChatId, ...g.telegramLinks.map((l) => l.chatId)].filter((c): c is string => Boolean(c)))],
    parent: g.fullName,
    students: g.students.map((s) => s.student.fullName),
  }));
}

export const telegram = Router();

telegram.get(
  "/status",
  route(["admin"], async (ctx) => {
    const [guardians, teachers, bot] = await Promise.all([recipients(ctx, "guardians", null), recipients(ctx, "teachers", null), telegramService.check()]);
    const summary = (list: Recipient[]) => ({ total: list.length, linked: list.filter((r) => r.chatIds.length).length });
    return { bot, configured: bot.state === "working", linkCodes: bot.state === "working" && Boolean(env.telegramWebhookSecret), guardians: summary(guardians), teachers: summary(teachers) };
  }),
);

telegram.post(
  "/broadcast",
  route(["admin"], async (ctx, req) => {
    const input = parse(z.object({ target: z.enum(TARGETS), classId: optId, profileId: optId, message: text(4000) }), req.body);
    if (!env.telegramBotToken) throw new AppError("Telegram is not set up yet. Add TELEGRAM_BOT_TOKEN to the server settings.", 503);
    if (input.target === "class" && !input.classId) throw AppError.badRequest("Choose a class.");
    const single = input.target === "student" || input.target === "teacher";
    if (single && !input.profileId) throw AppError.badRequest(`Choose a ${input.target}.`);
    const list = await recipients(ctx, input.target, single ? input.profileId : input.classId);
    if (single && !list.length) throw AppError.notFound(input.target === "student" ? "This student was not found, or has no guardian yet. No message was sent." : "This teacher was not found. No message was sent.");
    const reachable = list.filter((r) => r.chatIds.length);
    if (single && !reachable.length) throw AppError.conflict(`${list[0].parent} has not connected Telegram yet. No message was sent.`);
    if (!reachable.length) throw AppError.conflict("Nobody in this group has connected Telegram yet. No message was sent.");
    const jobs = reachable.flatMap((r) =>
      r.chatIds.map((chatId) => ({
        chatId,
        message: input.message.replaceAll("[Parent Name]", () => r.parent).replaceAll("[Student Name]", () => r.students.join(", ")),
      })),
    );
    let sent = 0;
    // Telegram allows about 30 messages a second.
    for (let i = 0; i < jobs.length; i += 20) {
      if (i) await new Promise((resolve) => setTimeout(resolve, 1000));
      const results = await Promise.allSettled(jobs.slice(i, i + 20).map((j) => telegramService.sendMessage(j.chatId, j.message, null)));
      sent += results.filter((r) => r.status === "fulfilled").length;
    }
    return { sent, failed: jobs.length - sent, notConnected: list.length - reachable.length };
  }),
);

const LINK_DAYS = 7;

/** One-time link (or code) that connects the Telegram of a teacher, or of a student's guardian. */
telegram.post(
  "/link-codes",
  route(["admin"], async (ctx, req) => {
    const input = parse(z.object({ profileId: z.string().min(1) }), req.body);
    if (!env.telegramBotToken || !env.telegramWebhookSecret) throw new AppError("The Telegram bot is not set up yet.", 503);
    const profile = await prisma.userProfile.findFirst({
      where: { id: input.profileId, branchId: ctx.branchId, isActive: true },
      include: { studentGuardians: { orderBy: { isPrimary: "desc" }, include: { guardian: true } } },
    });
    if (!profile) throw AppError.notFound("Record not found.");
    const guardian = profile.studentGuardians[0]?.guardian;
    if (profile.registrationNumber && !guardian) throw AppError.conflict("Add a guardian for this student first.");
    const username = await telegramService.username();
    if (!username) throw new AppError("The Telegram bot is not answering. Open the Telegram Messages page to see why.", 503);
    const { code } = await TelegramLinkUtils.generateLinkCode(guardian ? { guardianId: guardian.id } : { userId: profile.userId }, LINK_DAYS * 24 * 60);
    return { code, url: `https://t.me/${username}?start=link_${code}`, bot: username, for: guardian?.fullName ?? profile.fullName, student: guardian ? profile.fullName : null, validDays: LINK_DAYS };
  }, 201),
);

