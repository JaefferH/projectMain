import axios from "axios";
import { env } from "../../config/env";

export type BotCheck =
  | { state: "missing" | "refused" | "unreachable" }
  | { state: "working"; username: string; webhook: "connected" | "missing" | "failing" };

class TelegramService {
  private known?: { token: string; username: string };

  /** The bot's name, for t.me links. Remembered, so registering many people doesn't ask Telegram each time. */
  async username(): Promise<string | null> {
    const token = env.telegramBotToken;
    if (!token) return null;
    if (this.known?.token !== token) {
      const bot = await this.check();
      if (bot.state !== "working") return null;
      this.known = { token, username: bot.username };
    }
    return this.known.username;
  }

  /** Asks Telegram whether the saved token works. The answer never contains the token. */
  async check(): Promise<BotCheck> {
    if (!env.telegramBotToken) return { state: "missing" };
    const ask = (method: string) => axios.get(`${env.telegramApiBase}/bot${env.telegramBotToken}/${method}`, { timeout: 6_000, validateStatus: () => true });
    try {
      const [me, hook] = await Promise.all([ask("getMe"), ask("getWebhookInfo")]);
      // Telegram answers 401 for a cancelled token and 404 for a value that is no token at all.
      if (me.status === 401 || me.status === 404) return { state: "refused" };
      if (!me.data?.ok) return { state: "unreachable" };
      const info = hook.data?.result ?? {};
      const recent = info.last_error_date > Date.now() / 1000 - 3600 && info.pending_update_count > 0;
      return { state: "working", username: me.data.result.username, webhook: !info.url ? "missing" : recent ? "failing" : "connected" };
    } catch {
      return { state: "unreachable" };
    }
  }

  private async call(method: string, body: Record<string, unknown>) {
    if (!env.telegramBotToken) throw new Error("Telegram is not configured.");
    try {
      const { data } = await axios.post(`${env.telegramApiBase}/bot${env.telegramBotToken}/${method}`, body, { timeout: 10_000 });
      return data;
    } catch (error: any) {
      // Never log the request itself: its address contains the bot token.
      const reason = error.response?.data?.description ?? error.code ?? "request failed";
      console.error(`Telegram ${method} failed: ${reason}`);
      throw new Error(`Telegram ${method} failed: ${reason}`);
    }
  }

  /** parseMode null sends plain text, which is safe for anything a person typed. */
  sendMessage(chatId: string, text: string, parseMode: "HTML" | "Markdown" | null = "HTML") {
    return this.call("sendMessage", { chat_id: chatId, text, ...(parseMode && { parse_mode: parseMode }) });
  }

  async sendBulkMessage(chatIds: string[], message: string): Promise<{ successful: number; failed: number }> {
    let successful = 0;
    for (const chatId of chatIds) {
      try {
        await this.sendMessage(chatId, message);
        successful++;
      } catch {
        // Counted below.
      }
    }
    return { successful, failed: chatIds.length - successful };
  }
}

export const telegramService = new TelegramService();
