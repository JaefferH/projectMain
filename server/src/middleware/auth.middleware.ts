import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/prisma";
import { AppError } from "../shared/errors/AppError";
import { asyncHandler } from "../shared/utils/asyncHandler";
import { ROLE_HIERARCHY, SYSTEM_ROLES, SystemRole } from "../shared/constants/roles";

export const SESSION_COOKIE = "portal_session";
export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export function sessionToken(req: Request): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === SESSION_COOKIE) return part.slice(at + 1).trim() || null;
  }
  return null;
}

/**
 * Loads the signed-in user from the database on every request, so a deactivated account,
 * a changed role or a sign-out takes effect immediately.
 */
export const authenticate = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (req.user) return next();
  const token = sessionToken(req);
  if (!token) throw AppError.unauthorized("Please sign in.");

  const session = await prisma.userSession.findUnique({
    where: { refreshToken: hashToken(token) },
    include: {
      user: {
        include: {
          role: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
          profile: { include: { branch: { select: { id: true, name: true, code: true } } } },
          organization: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });
  if (!session?.isActive || session.expiresAt < new Date() || !session.user.isActive) {
    throw AppError.unauthorized("Your session has ended. Please sign in again.");
  }
  if (Date.now() - session.lastActivityAt.getTime() > 5 * 60_000) {
    await prisma.userSession.updateMany({ where: { id: session.id }, data: { lastActivityAt: new Date() } });
  }

  const { user } = session;
  const roles = user.role.map((r) => r.role.name);
  const profileType =
    roles.includes(SYSTEM_ROLES.SUPER_ADMIN) || roles.includes(SYSTEM_ROLES.ADMIN)
      ? "ADMIN"
      : roles.includes(SYSTEM_ROLES.TEACHER)
        ? "TEACHER"
        : roles.includes(SYSTEM_ROLES.STUDENT)
          ? "STUDENT"
          : null;

  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    organizationId: user.organizationId,
    organization: user.organization,
    mustChangePassword: user.mustChangePassword,
    profileId: user.profile?.id ?? null,
    roles: user.role.map(({ role }) => ({
      id: role.id,
      name: role.name,
      permissions: role.permissions.map(({ permission }) => ({ id: permission.id, name: permission.name })),
    })),
    profile: user.profile && {
      id: user.profile.id,
      fullName: user.profile.fullName,
      email: user.profile.email,
      phone: user.profile.phone,
      photoUrl: user.profile.photoUrl,
      employeeNumber: user.profile.employeeNumber,
      registrationNumber: user.profile.registrationNumber,
      branch: user.profile.branch,
      type: profileType,
    },
    profileType,
    sessionId: session.id,
  };
  next();
});

/** Accounts on a temporary password can do nothing until they choose their own. */
export const requireOwnPassword = (req: Request, _res: Response, next: NextFunction) =>
  next(req.user?.mustChangePassword ? AppError.forbidden("Choose a new password before continuing.") : undefined);

/** Browsers can't add this header to a cross-site form post, so it blocks request forgery. */
export const requireSameSite = (req: Request, _res: Response, next: NextFunction) =>
  next(
    ["GET", "HEAD", "OPTIONS"].includes(req.method) || req.get("x-requested-with") === "portal"
      ? undefined
      : AppError.forbidden("Request blocked."),
  );

export const authorize = (...requiredPermissions: string[]) =>
  asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new AppError("Not authenticated", 401);
    if (req.user.roles.some((r) => r.name === SYSTEM_ROLES.SUPER_ADMIN)) return next();
    const held = req.user.roles.flatMap((role) => role.permissions.map((p) => p.name));
    if (!requiredPermissions.every((p) => held.includes(p))) {
      throw new AppError("You don't have permission to perform this action", 403);
    }
    next();
  });

export const requireMinRole = (minimumRole: SystemRole) =>
  asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new AppError("Not authenticated", 401);
    const level = Math.max(0, ...req.user.roles.map((r) => ROLE_HIERARCHY[r.name as SystemRole] ?? 0));
    if (level < ROLE_HIERARCHY[minimumRole]) throw new AppError("You don't have sufficient permissions", 403);
    next();
  });
