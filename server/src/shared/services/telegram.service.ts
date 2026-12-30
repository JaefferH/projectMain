import axios from "axios";
import { env } from "../../config/env";

class TelegramService {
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
