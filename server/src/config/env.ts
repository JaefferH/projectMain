import dotenv from "dotenv";

dotenv.config({ quiet: true });

const optional = (name: string) => process.env[name]?.trim() || undefined;

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  PORT: Number(process.env.PORT ?? 5000),
  DATABASE_URL: optional("DATABASE_URL"),
  CLIENT_URL: optional("CLIENT_URL") ?? "http://localhost:5173",
  brevoApiKey: optional("BREVO_API_KEY") ?? "",
  brevoSenderName: optional("BREVO_SENDER_NAME") ?? "",
  brevoSenderEmail: optional("BREVO_SENDER_EMAIL") ?? "",
  r2Endpoint: optional("R2_ENDPOINT") ?? "",
  r2AccessKeyId: optional("R2_ACCESS_KEY_ID") ?? "",
  r2SecretAccessKey: optional("R2_SECRET_ACCESS_KEY") ?? "",
  r2BucketName: optional("R2_BUCKET_NAME") ?? "",
  r2PublicUrl: optional("R2_PUBLIC_URL") ?? "",
  telegramBotToken: optional("TELEGRAM_BOT_TOKEN"),
  telegramWebhookSecret: optional("TELEGRAM_WEBHOOK_SECRET"),
  /** Overridden in tests so no real message is ever sent. */
  telegramApiBase: optional("TELEGRAM_API_BASE") ?? "https://api.telegram.org",
  redisUrl: optional("REDIS_URL"),
};
