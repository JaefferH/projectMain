import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { authenticate, requireMinRole, requireOwnPassword, requireSameSite } from "./middleware/auth.middleware";
import { errorMiddleware } from "./middleware/error.middleware";
import telegramWebhook from "./modules/notification/gateway/telegram/telegram.routes";
import { managementRoutes } from "./modules/routes";
import authRoutes from "./portal/auth";
import portalRoutes from "./portal";
import { AppError } from "./shared/errors/AppError";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.get("/api/health", async (_req, res) => {
  const database = env.DATABASE_URL ? await prisma.$queryRaw`SELECT 1`.then(() => "connected", () => "unreachable") : "not configured";
  res.status(database === "connected" ? 200 : 503).json({ status: database === "connected" ? "ok" : "error", database });
});

app.use("/api", (_req: Request, _res: Response, next: NextFunction) =>
  next(env.DATABASE_URL ? undefined : new AppError("The school database has not been connected yet. Nothing was saved.", 503)),
);

// Called by Telegram itself, which proves who it is with a shared secret instead of a session.
app.use("/api/telegram", telegramWebhook);

app.use("/api", requireSameSite);
app.use("/api/auth", authRoutes);
app.use("/api/portal", portalRoutes);

// The older management API: read-only and for administrators. Every change goes through /api/portal, so one set of
// rules (class capacity, closed terms, receipt numbers, archiving) applies to every write.
const readOnly = (req: Request, _res: Response, next: NextFunction) =>
  next(req.method === "GET" ? undefined : new AppError("This endpoint is read-only. Use /api/portal to make changes.", 405));
for (const [path, router] of managementRoutes) {
  app.use(`/api/${path}`, authenticate, requireOwnPassword, requireMinRole("ADMIN"), readOnly, router);
}

app.use("/api", (_req, _res, next) => next(AppError.notFound("Not found.")));
app.use(errorMiddleware);

export default app;
