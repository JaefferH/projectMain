import crypto from "crypto";
import { Request, Response, Router } from "express";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../config/bcrypt";
import { env } from "../config/env";
import { SESSION_COOKIE, authenticate, hashToken, sessionToken } from "../middleware/auth.middleware";
import { AppError } from "../shared/errors/AppError";
import { asyncHandler } from "../shared/utils/asyncHandler";
import { ctxOf, optEmail, optText, parse, password, prisma, text, username } from "./common";

const SESSION_HOURS = 12;
const THROTTLE_MINUTES = 15;
const dummyHash = hashPassword(crypto.randomUUID());

const cookie = (req: Request) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.isProduction || req.secure,
  path: "/api",
});

const throttleKeys = (ip: string, name: string) => [
  { key: hashToken(`user|${ip}|${name}`), max: 5 },
  { key: hashToken(`ip|${ip}`), max: 50 },
];

async function assertNotThrottled(keys: { key: string; max: number }[]) {
  const rows = await prisma.loginThrottle.findMany({ where: { key: { in: keys.map((k) => k.key) }, expiresAt: { gt: new Date() } } });
  if (rows.some((row) => row.failures >= keys.find((k) => k.key === row.key)!.max)) {
    throw new AppError(`Too many failed sign-ins. Please wait ${THROTTLE_MINUTES} minutes and try again.`, 429);
  }
}

async function recordFailure(keys: { key: string }[]) {
  const expires = new Date(Date.now() + THROTTLE_MINUTES * 60_000);
  for (const { key } of keys) {
    await prisma.$executeRaw`
      INSERT INTO "LoginThrottle" ("key", "failures", "expiresAt") VALUES (${key}, 1, ${expires})
      ON CONFLICT ("key") DO UPDATE SET
        "failures" = CASE WHEN "LoginThrottle"."expiresAt" < ${new Date()} THEN 1 ELSE "LoginThrottle"."failures" + 1 END,
        "expiresAt" = ${expires}`;
  }
}

export async function me(req: Request) {
  const ctx = ctxOf(req);
  const profile = await prisma.userProfile.findUniqueOrThrow({ where: { id: ctx.profileId } });
  return {
    id: ctx.profileId,
    name: profile.fullName,
    username: req.user!.username,
    role: ctx.role,
    isSuper: ctx.isSuper,
    mustChangePassword: req.user!.mustChangePassword,
    profile: {
      fullName: profile.fullName,
      fathersName: profile.fathersName,
      mothersName: profile.mothersName,
      gender: profile.gender,
      email: profile.email,
      phone: profile.phone,
      address: profile.address,
    },
  };
}

const router = Router();

router.post(
  "/login",
  asyncHandler(async (req: Request, res: Response) => {
    const input = parse(z.object({ username: text(100), password: z.string().min(1, "is required").max(200) }), req.body);
    const name = input.username.toLowerCase();
    const keys = throttleKeys(req.ip ?? "unknown", name);
    await assertNotThrottled(keys);

    const user = await prisma.user.findFirst({
      where: { OR: [{ username: name }, { username: input.username }] },
      include: { profile: { select: { id: true } } },
    });
    // Always run the comparison so response time doesn't reveal which usernames exist.
    const valid = await verifyPassword(input.password, user?.passwordHash ?? (await dummyHash));
    if (!user || !valid || !user.isActive || !user.profile) {
      await recordFailure(keys);
      throw AppError.unauthorized("Incorrect username or password.");
    }

    const token = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    await prisma.$transaction([
      prisma.userSession.deleteMany({ where: { userId: user.id, OR: [{ expiresAt: { lt: now } }, { isActive: false }] } }),
      prisma.userSession.create({
        data: {
          userId: user.id,
          refreshToken: hashToken(token),
          ipAddress: req.ip,
          userAgent: req.get("user-agent")?.slice(0, 300),
          expiresAt: new Date(now.getTime() + SESSION_HOURS * 3600_000),
        },
      }),
      prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now } }),
      prisma.loginThrottle.deleteMany({ where: { OR: [{ key: keys[0].key }, { expiresAt: { lt: now } }] } }),
    ]);

    res.cookie(SESSION_COOKIE, token, cookie(req));
    req.headers.cookie = `${SESSION_COOKIE}=${token}`;
    await new Promise<void>((resolve, reject) => authenticate(req, res, (e?: unknown) => (e ? reject(e) : resolve())));
    res.json({ success: true, data: await me(req) });
  }),
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token = sessionToken(req);
    if (token) await prisma.userSession.deleteMany({ where: { refreshToken: hashToken(token) } });
    res.clearCookie(SESSION_COOKIE, cookie(req));
    res.json({ success: true, data: null });
  }),
);

router.use(authenticate);

router.get("/me", asyncHandler(async (req, res) => void res.json({ success: true, data: await me(req) })));

router.post(
  "/change-password",
  asyncHandler(async (req, res) => {
    const input = parse(z.object({ currentPassword: z.string().max(200), newPassword: password }), req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    const keys = [{ key: hashToken(`change|${user.id}`), max: 10 }];
    await assertNotThrottled(keys);
    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
      await recordFailure(keys);
      throw AppError.badRequest("Your current password is incorrect.");
    }
    if (input.newPassword === input.currentPassword || input.newPassword.toLowerCase() === user.username) {
      throw AppError.badRequest("Choose a password that differs from your current password and your username.");
    }
    const passwordHash = await hashPassword(input.newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() } }),
      // Sign out every other device.
      prisma.userSession.deleteMany({ where: { userId: user.id, id: { not: req.user!.sessionId } } }),
    ]);
    res.json({ success: true, data: null });
  }),
);

router.patch(
  "/profile",
  asyncHandler(async (req, res) => {
    const ctx = ctxOf(req);
    if (req.user!.mustChangePassword) throw AppError.forbidden("Choose a new password before continuing.");
    // A student's identity record is kept by the school office.
    if (ctx.role === "student") throw AppError.forbidden("Please ask the school office to change your details.");
    const input = parse(
      z.object({
        fullName: text(),
        mothersName: optText(),
        gender: z.enum(["MALE", "FEMALE"]).nullish(),
        email: optEmail,
        phone: optText(40),
        address: optText(300),
        username,
      }),
      req.body,
    );
    const { username: name, ...profile } = input;
    if (await prisma.user.findFirst({ where: { username: name, NOT: { id: ctx.userId } } })) {
      throw AppError.conflict("That username is already taken.");
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: ctx.userId }, data: { username: name } }),
      prisma.userProfile.update({ where: { id: ctx.profileId }, data: profile }),
    ]);
    req.user!.username = name;
    res.json({ success: true, data: await me(req) });
  }),
);

export default router;
