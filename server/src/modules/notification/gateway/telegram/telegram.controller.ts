import crypto from "crypto";
import { Request, Response } from "express";
import { env } from "../../../../config/env";
import { AppError } from "../../../../shared/errors/AppError";
import { asyncHandler } from "../../../../shared/utils/asyncHandler";
import { telegramBotService } from "./telegram-bot.service";

const digest = (value: string) => crypto.createHash("sha256").update(value).digest();

class TelegramController {
  /** Telegram sends the secret chosen in setWebhook with every update. Anything without it is not Telegram. */
  handleWebhook = asyncHandler(async (req: Request, res: Response) => {
    const given = req.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (!env.telegramWebhookSecret || !crypto.timingSafeEqual(digest(given), digest(env.telegramWebhookSecret))) {
      throw AppError.forbidden("Not allowed.");
    }
    // Telegram repeats an update until it gets a 200, so a failure here must not loop.
    try {
      await telegramBotService.processUpdate(req.body);
    } catch (error) {
      console.error("Telegram update failed:", error instanceof Error ? error.message : error);
    }
    res.json({ ok: true });
  });
}

export const telegramController = new TelegramController();
