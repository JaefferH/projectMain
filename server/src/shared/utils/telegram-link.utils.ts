import crypto from "crypto";
import { prisma } from "../../config/prisma";

const hash = (code: string) => crypto.createHash("sha256").update(code).digest("hex");
type Owner = { userId: string } | { guardianId: string };

/** One-time codes that connect a Telegram chat to a person. Kept in the database, hashed, so they work on any server. */
export class TelegramLinkUtils {
  static async generateLinkCode(owner: Owner, minutes = 24 * 60): Promise<{ code: string; expiresAt: Date }> {
    const random = crypto.randomBytes(5).toString("hex").toUpperCase();
    const code = "guardianId" in owner ? `GUA-${random}` : random;
    const expiresAt = new Date(Date.now() + minutes * 60_000);
    await prisma.$transaction([
      prisma.telegramLinkCode.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
      prisma.telegramLinkCode.create({ data: { ...owner, codeHash: hash(code), expiresAt } }),
    ]);
    return { code, expiresAt };
  }

  /** Uses the code up: a second attempt with the same code finds nothing. */
  static async consume(code: string) {
    const rows = await prisma.telegramLinkCode.findMany({ where: { codeHash: hash(code.trim().toUpperCase()), expiresAt: { gt: new Date() } } });
    if (!rows[0]) return null;
    const { count } = await prisma.telegramLinkCode.deleteMany({ where: { codeHash: rows[0].codeHash } });
    return count ? rows[0] : null;
  }
}
